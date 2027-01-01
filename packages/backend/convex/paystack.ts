import { v } from "convex/values";
import {
  action,
  internalAction,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { authComponent } from "./auth";
import { roundMoney } from "@gouplift/shared/payouts";
import { resolveReturnOrigin } from "./lib/constants";
import { clientDonationSourceValidator } from "./lib/donationSource";
import { requireLegalAcceptance } from "./lib/legal";
import {
  PaystackNotConfiguredError,
  getPaystackConfig,
  initializePaystackTransaction,
  isLiveSiteOrigin,
} from "./lib/paystack";
import { settlePaystackPayment } from "./lib/paystackSettle";
import {
  clearJobAlerts,
  describeError,
  reportProblem,
} from "./lib/systemAlerts";

// Paying through Paystack: starting the payment, and the two ways of finding
// out how it ended when its notification (paystackWebhook.ts) hasn't said.
// Paystack's page takes the donor's phone number or card, so none of that
// passes through here.

const CHECKOUT_FAILED = "Could not start checkout. Please try again.";
const NOT_AVAILABLE =
  "Paying with M-Pesa or card isn't available right now. Please try again later.";

const donationStatus = v.union(
  v.literal("PENDING"),
  v.literal("COMPLETED"),
  v.literal("FAILED"),
  v.literal("CANCELLED"),
  v.literal("REFUNDED"),
);

export const startPaystackCheckout = action({
  args: {
    fundraiserId: v.id("fundraisers"),
    grossAmount: v.number(),
    message: v.optional(v.string()),
    // Ignored; see startDonationCheckout.
    shareAsTestimonial: v.optional(v.boolean()),
    isAnonymous: v.boolean(),
    donorName: v.optional(v.string()),
    donorEmail: v.optional(v.string()),
    donorPhone: v.optional(v.string()),
    // window.location.origin from the client, checked against
    // ALLOWED_APP_ORIGINS before it is used.
    origin: v.string(),
    // Attribution only. Omit for a normal GoUplift checkout.
    source: v.optional(clientDonationSourceValidator),
    // Ticked by the donor; see startDonationCheckout.
    acceptedLegal: v.optional(v.boolean()),
  },
  returns: v.object({
    donationId: v.id("donations"),
    checkoutUrl: v.string(),
  }),
  handler: async (
    ctx,
    args,
  ): Promise<{ donationId: Id<"donations">; checkoutUrl: string }> => {
    requireLegalAcceptance(args.acceptedLegal);

    // Paystack counts whole cents, so the donation is for exactly what it will
    // be asked to charge.
    const grossAmount = roundMoney(args.grossAmount);
    if (!Number.isFinite(grossAmount) || grossAmount <= 0) {
      throw new Error("Donation amount must be greater than 0.");
    }

    const donorEmail = args.donorEmail?.trim();
    if (!donorEmail) {
      throw new Error("Email is required.");
    }

    // Before anything is created: a donor who can't pay shouldn't leave a
    // pending donation behind, and staff should hear that Paystack isn't set up.
    const config = getPaystackConfig();
    if (!config) {
      await reportProblem(ctx, {
        kind: "PAYSTACK_NOT_CONFIGURED",
        detail: new PaystackNotConfiguredError().message,
      });
      throw new Error(NOT_AVAILABLE);
    }

    // Where the donor goes back to: the fundraiser they supported, on the
    // domain they started from.
    const returnOrigin = resolveReturnOrigin(args.origin);
    if (config.mode === "test" && isLiveSiteOrigin(returnOrigin)) {
      await reportProblem(ctx, {
        kind: "PAYSTACK_TEST_KEY_ON_LIVE_SITE",
        detail:
          "A donor tried to pay on the live site, and this deployment has a Paystack test key.",
      });
      throw new Error(NOT_AVAILABLE);
    }

    // The same hourly allowance as the other ways of paying, per email.
    const emailKey = `donate:email:${donorEmail.toLowerCase()}`;
    const limit = await ctx.runQuery(internal.lib.rateLimit.check, {
      key: emailKey,
    });
    if (!limit.allowed) {
      const minutes = Math.ceil((limit.retryAfterMs ?? 0) / 60_000);
      throw new Error(
        `Too many donation attempts. Please try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
      );
    }

    // Who the donor is comes from their session, never from an argument.
    const authUser = await authComponent.safeGetAuthUser(ctx);
    let donorUserId: Id<"users"> | undefined;
    if (authUser) {
      const user = await ctx.runQuery(internal.donations.getUserByAuthUserId, {
        authUserId: authUser._id,
      });
      donorUserId = user?._id;
    }

    // Chosen here and saved with the donation before Paystack hears of it, so a
    // notification that arrives before the call below returns can find it.
    // Letters, digits and hyphens only: that is all Paystack takes.
    const reference = `gu-${crypto.randomUUID()}`;

    const donationId: Id<"donations"> = await ctx.runMutation(
      internal.donations.createPendingDonation,
      {
        fundraiserId: args.fundraiserId,
        grossAmount,
        currency: "KES",
        message: args.message,
        isAnonymous: args.isAnonymous,
        donorUserId,
        donorName: args.donorName,
        donorEmail,
        donorPhone: args.donorPhone,
        source: args.source,
        acceptedLegal: true,
        paystackReference: reference,
      },
    );

    // Paystack adds the reference to the address; the page checks the
    // donation's real status, so paying, failing and cancelling all land here.
    const returnUrl = `${returnOrigin}/fundraiser/${args.fundraiserId}?donation=${donationId}`;

    let checkoutUrl: string;
    try {
      const session = await initializePaystackTransaction({
        email: donorEmail,
        amountKes: grossAmount,
        reference,
        returnUrl,
        cancelUrl: returnUrl,
        // Ids only: the dashboard is for staff, and names stay out of it.
        details: [
          {
            label: "GoUplift fundraiser",
            key: "fundraiser_id",
            value: args.fundraiserId,
          },
          { label: "GoUplift donation", key: "donation_id", value: donationId },
        ],
      });
      checkoutUrl = session.authorizationUrl;
    } catch (error) {
      // The donor never got a page to pay on, so this donation can't be paid.
      // (If Paystack did get the request and the answer was lost, a payment
      // that somehow happens is still found by its reference.)
      await ctx.runMutation(internal.donations.markDonationFailed, {
        donationId,
        status: "FAILED",
        failureReason: `Paystack checkout couldn't be started: ${describeError(error)}`,
      });
      if (error instanceof PaystackNotConfiguredError) {
        await reportProblem(ctx, {
          kind: "PAYSTACK_NOT_CONFIGURED",
          detail: error.message,
        });
        throw new Error(NOT_AVAILABLE);
      }
      throw new Error(CHECKOUT_FAILED);
    }

    // Counted only when it worked, as for the other ways of paying.
    await ctx.runMutation(internal.lib.rateLimit.increment, { key: emailKey });

    return { donationId, checkoutUrl };
  },
});

// ---- When the notification hasn't said ----------------------------------

// Named so the actions below, which call the query in this same file, don't
// leave TypeScript to work out a type that depends on itself.
type DonationToConfirm = {
  _id: Id<"donations">;
  status: "PENDING" | "COMPLETED" | "FAILED" | "CANCELLED" | "REFUNDED";
  grossAmount: number;
  currency: "KES";
  reference: string;
};

export const getPaystackDonationToConfirm = internalQuery({
  args: { donationId: v.id("donations") },
  handler: async (ctx, args): Promise<DonationToConfirm | null> => {
    const donation = await ctx.db.get(args.donationId);
    if (
      !donation ||
      donation.provider !== "PAYSTACK" ||
      !donation.paystackReference
    ) {
      return null;
    }
    return {
      _id: donation._id,
      status: donation.status,
      grossAmount: donation.grossAmount,
      currency: donation.currency,
      reference: donation.paystackReference,
    };
  },
});

// A donor's page can ask again and again; Paystack is asked at most this often
// per donation.
const CONFIRM_MAX_ASKS = 10;
const CONFIRM_WINDOW_MS = 10 * 60 * 1000;

/**
 * For the page a donor lands on after Paystack: asks Paystack how their
 * payment ended and records it, so it shows as paid even if Paystack's
 * notification is late. Anyone who has the donation's id can call it, and all
 * it can do is bring in what Paystack itself says, so it is safe to leave open.
 * Returns the donation's status, or null if there is no such Paystack donation.
 */
export const confirmPaystackDonation = action({
  args: { donationId: v.id("donations") },
  returns: v.union(v.null(), v.object({ status: donationStatus })),
  handler: async (
    ctx,
    args,
  ): Promise<{ status: DonationToConfirm["status"] } | null> => {
    const donation: DonationToConfirm | null = await ctx.runQuery(
      internal.paystack.getPaystackDonationToConfirm,
      { donationId: args.donationId },
    );
    if (!donation) return null;

    // A finished donation needs no question. A failed one isn't finished: the
    // donor can try again on the same checkout and pay.
    if (donation.status === "PENDING" || donation.status === "FAILED") {
      const allowed = await ctx.runMutation(internal.lib.rateLimit.consume, {
        key: `paystack:confirm:${donation._id}`,
        max: CONFIRM_MAX_ASKS,
        windowMs: CONFIRM_WINDOW_MS,
      });
      if (allowed.allowed) {
        try {
          await settlePaystackPayment(ctx, {
            donation,
            reference: donation.reference,
            trigger: "verify",
          });
        } catch (error) {
          // Not the donor's problem: the notification or the next check will
          // settle it. Only a missing key is something staff must hear about.
          if (error instanceof PaystackNotConfiguredError) {
            await reportProblem(ctx, {
              kind: "PAYSTACK_NOT_CONFIGURED",
              detail: error.message,
            });
          }
        }
      }
    }

    const after: DonationToConfirm | null = await ctx.runQuery(
      internal.paystack.getPaystackDonationToConfirm,
      { donationId: args.donationId },
    );
    return after ? { status: after.status } : null;
  },
});

// ---- The check that runs every few minutes ------------------------------

// Paystack says to ask after about three minutes: an M-Pesa prompt that is
// ignored sends no notification at all.
const CHECK_AFTER_MS = 3 * 60 * 1000;
// Fresh payments are asked about at every run. Older ones are mostly donors
// who opened the page and left, so they are asked less often, and given up on
// after the three days for which Paystack keeps sending its own notifications.
const RECENT_FOR_MS = 2 * 60 * 60 * 1000;
const GIVE_UP_AFTER_MS = 72 * 60 * 60 * 1000;
export const CHECK_EVERY_MS = 10 * 60 * 1000;
// Every 36th run (six hours) also looks at the older ones.
const OLDER_EVERY_RUNS = 36;
const MAX_PER_RUN = 200;
// Paystack isn't answering: stop instead of waiting on every payment in turn.
const STOP_AFTER_FAILURES = 3;

/**
 * How long ago a waiting payment must have been started to be asked about in
 * the run at `nowMs`: payments at least `minAgeMs` and under `maxAgeMs` old.
 */
export function paymentsToCheck(nowMs: number): {
  minAgeMs: number;
  maxAgeMs: number;
}[] {
  const windows = [{ minAgeMs: CHECK_AFTER_MS, maxAgeMs: RECENT_FOR_MS }];
  if (Math.floor(nowMs / CHECK_EVERY_MS) % OLDER_EVERY_RUNS === 0) {
    windows.push({ minAgeMs: RECENT_FOR_MS, maxAgeMs: GIVE_UP_AFTER_MS });
  }
  return windows;
}

export const listPaymentsToCheck = internalQuery({
  args: {
    startedAfter: v.number(),
    startedBefore: v.number(),
    limit: v.number(),
  },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("donations")
      .withIndex("by_provider_and_status_and_createdAt", (q) =>
        q
          .eq("provider", "PAYSTACK")
          .eq("status", "PENDING")
          .gt("createdAt", args.startedAfter)
          .lt("createdAt", args.startedBefore),
      )
      // Newest first, so fresh payments are never crowded out by old ones.
      .order("desc")
      .take(args.limit);
    return rows.flatMap((donation) =>
      donation.paystackReference
        ? [
            {
              _id: donation._id,
              grossAmount: donation.grossAmount,
              currency: donation.currency,
              reference: donation.paystackReference,
            },
          ]
        : [],
    );
  },
});

/** Closes the alerts an earlier failed run left. Part of finishing a run. */
export const clearCheckAlerts = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    await clearJobAlerts(ctx, "JOB_PAYSTACK_CHECK_FAILED");
    return null;
  },
});

/**
 * Asks Paystack about the payments still waiting and records the ones that
 * ended. Run by guardedJobs.checkPaystackPayments, never straight from a cron.
 * One payment that can't be settled doesn't stop the rest; a run where Paystack
 * couldn't be asked about anything is a failure, so staff are told.
 */
export const checkPendingPayments = internalAction({
  args: {},
  returns: v.null(),
  handler: async (ctx): Promise<null> => {
    const now = Date.now();
    const seen = new Set<string>();
    const due: {
      _id: Id<"donations">;
      grossAmount: number;
      currency: "KES";
      reference: string;
    }[] = [];
    for (const window of paymentsToCheck(now)) {
      const rows = await ctx.runQuery(internal.paystack.listPaymentsToCheck, {
        startedAfter: now - window.maxAgeMs,
        startedBefore: now - window.minAgeMs,
        limit: MAX_PER_RUN,
      });
      for (const row of rows) {
        if (!seen.has(row._id)) {
          seen.add(row._id);
          due.push(row);
        }
      }
    }

    let asked = 0;
    let answered = 0;
    let failures = 0;
    let lastFailure = "";
    for (const donation of due.slice(0, MAX_PER_RUN)) {
      asked += 1;
      try {
        await settlePaystackPayment(ctx, {
          donation,
          reference: donation.reference,
          trigger: "verify",
        });
        answered += 1;
        failures = 0;
      } catch (error) {
        if (error instanceof PaystackNotConfiguredError) {
          await reportProblem(ctx, {
            kind: "PAYSTACK_NOT_CONFIGURED",
            detail: error.message,
          });
          throw error;
        }
        failures += 1;
        lastFailure = describeError(error);
        if (failures >= STOP_AFTER_FAILURES) break;
      }
    }

    if (asked > 0 && answered === 0) {
      throw new Error(
        `Paystack couldn't be asked about any of ${due.length} waiting payment${due.length === 1 ? "" : "s"}. Last problem: ${lastFailure}`,
      );
    }

    await ctx.runMutation(internal.paystack.clearCheckAlerts, {});
    return null;
  },
});
