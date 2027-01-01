import { v } from "convex/values";
import {
  action,
  httpAction,
  internalMutation,
  internalQuery,
  query,
  type ActionCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { Id } from "./_generated/dataModel";
import { authComponent } from "./auth";
import { PLATFORM_FEE_RATE } from "@gouplift/shared/constants/platform-fee";
import { resolveReturnOrigin } from "./lib/constants";
import { assertAcceptsDonations } from "./lib/donationGate";
import { legalAcceptance, requireLegalAcceptance } from "./lib/legal";
import {
  clientDonationSourceValidator,
  donationSourceValidator,
} from "./lib/donationSource";
import { creditCompletedDonation } from "./lib/fundraiserTotals";
import { recordCompletedDonation } from "./lib/payoutBalance";
import { describeError, reportProblem } from "./lib/systemAlerts";
import { normalizeDonorName } from "@gouplift/shared/donation-activity";

function roundToCents(amount: number): number {
  return Math.round(amount * 100) / 100;
}

export const getUserByAuthUserId = internalQuery({
  args: { authUserId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("users")
      .withIndex("by_authUserId", (q) => q.eq("authUserId", args.authUserId))
      .unique();
  },
});

function mapSourceChannel(
  sourceChannel?: string,
): "SASAPAY_WALLET" | "MPESA" | "AIRTEL_MONEY" | "CARD" | "BANK" | undefined {
  switch (sourceChannel?.toUpperCase()) {
    case "M-PESA":
    case "MPESA":
      return "MPESA";
    case "AIRTEL":
    case "AIRTEL MONEY":
      return "AIRTEL_MONEY";
    case "CARD":
      return "CARD";
    case "SASAPAY":
      return "SASAPAY_WALLET";
    default:
      return undefined;
  }
}

export const donationCallback = httpAction(async (ctx, request) => {
  const url = new URL(request.url);
  const token = url.searchParams.get("token");
  const secret = process.env.SASAPAY_CALLBACK_SECRET;
  if (!secret) {
    // Not a stranger's mistake: until this is set every real notification is
    // turned away too, and donations stay pending.
    await reportProblem(ctx, { kind: "SASAPAY_NOT_CONFIGURED" });
    return new Response("Unauthorized", { status: 401 });
  }
  if (!token || token !== secret) {
    await reportProblem(ctx, {
      kind: "SASAPAY_CALLBACK_REJECTED",
      detail: token ? "The token was wrong." : "There was no token.",
    });
    return new Response("Unauthorized", { status: 401 });
  }

  // From here it is SasaPay's notification. If we fail to handle it, record
  // that and still fail the same way as before (an error response, so SasaPay
  // may send it again).
  try {
    return await handleSasaPayNotification(ctx, request);
  } catch (error) {
    await reportProblem(ctx, {
      kind: "SASAPAY_CALLBACK_FAILED",
      detail: describeError(error),
    });
    throw error;
  }
});

async function handleSasaPayNotification(
  ctx: ActionCtx,
  request: Request,
): Promise<Response> {
  const payload = await request.json();

  const checkoutRequestId: string | undefined = payload.CheckoutRequestID;
  const resultCode: string | undefined = payload.ResultCode?.toString();
  const resultDesc: string | undefined = payload.ResultDesc;
  const transactionCode: string | undefined = payload.TransactionCode;
  const sourceChannel: string | undefined = payload.SourceChannel;

  if (!checkoutRequestId) {
    // Only the field names are recorded, never the values.
    await reportProblem(ctx, {
      kind: "SASAPAY_CALLBACK_FAILED",
      detail: `The notification had no CheckoutRequestID. Fields it had: ${Object.keys(
        payload,
      )
        .slice(0, 20)
        .join(", ")}.`,
    });
    return new Response("Missing CheckoutRequestID", { status: 400 });
  }

  const donation = await ctx.runQuery(
    internal.donations.getDonationByCheckoutRequestId,
    { checkoutRequestId },
  );

  if (!donation) {
    // Nothing on our side matches this — most likely a stale/replayed
    // callback. Acknowledge with 200 so SasaPay stops retrying, but don't
    // touch anything since there's no donation to update.
    //
    // A failed payment with no donation is harmless. A successful one means
    // a donor has paid and nothing was recorded, which is worth a person
    // looking at; this answer means SasaPay won't send it again.
    if (resultCode === "0") {
      await reportProblem(ctx, {
        kind: "SASAPAY_PAYMENT_UNMATCHED",
        reference: checkoutRequestId,
        detail: `CheckoutRequestID ${checkoutRequestId}${
          transactionCode ? `, transaction ${transactionCode}` : ""
        }.`,
      });
    }
    return new Response("OK", { status: 200 });
  }

  if (resultCode === "0") {
    // markDonationCompleted no-ops if this donation is already COMPLETED,
    // so a retried callback for the same transaction is safe to process
    // again — no separate idempotency check needed here.
    await ctx.runMutation(internal.donations.markDonationCompleted, {
      donationId: donation._id,
      providerTransactionCode: transactionCode,
      providerPayload: JSON.stringify(payload),
      paymentMethod: mapSourceChannel(sourceChannel),
    });
  } else {
    await ctx.runMutation(internal.donations.markDonationFailed, {
      donationId: donation._id,
      status: "FAILED",
      failureReason: resultDesc ?? `SasaPay ResultCode ${resultCode}`,
    });
  }

  // SasaPay's docs don't specify a required acknowledgment body — plain
  // 200 is the safe default so it doesn't keep retrying a callback
  // you've already handled.
  return new Response("OK", { status: 200 });
}

export const startDonationCheckout = action({
  args: {
    fundraiserId: v.id("fundraisers"),
    grossAmount: v.number(),
    message: v.optional(v.string()),
    // Ignored. The donate form used to offer the message as a testimonial; it
    // doesn't any more, but a page that was open during the change may still
    // send this, and must not be turned away for it.
    shareAsTestimonial: v.optional(v.boolean()),
    isAnonymous: v.boolean(),
    donorName: v.optional(v.string()),
    donorEmail: v.optional(v.string()),
    donorPhone: v.optional(v.string()),
    // Pass window.location.origin from the client — validated against
    // ALLOWED_APP_ORIGINS below, not trusted as-is.
    origin: v.string(),
    // Attribution only. Omit for a normal GoUplift checkout.
    source: v.optional(clientDonationSourceValidator),
    // The donor ticked the box agreeing to the Terms of Use and Privacy Policy.
    // Optional only so a page open before this existed gets a clear message,
    // not a validation error; the checkout refuses anything but true.
    acceptedLegal: v.optional(v.boolean()),
  },
  handler: async (
    ctx,
    args,
  ): Promise<{ donationId: Id<"donations">; checkoutUrl: string }> => {
    requireLegalAcceptance(args.acceptedLegal);

    if (args.grossAmount <= 0) {
      throw new Error("Donation amount must be greater than 0.");
    }

    if (!args.donorEmail?.trim()) {
      throw new Error("Email is required.");
    }

    const emailKey = `donate:email:${args.donorEmail.toLowerCase().trim()}`;

    const limit = await ctx.runQuery(internal.lib.rateLimit.check, {
      key: emailKey,
    });

    if (!limit.allowed) {
      const minutes = Math.ceil((limit.retryAfterMs ?? 0) / 60_000);
      throw new Error(
        `Too many donation attempts. Please try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
      );
    }

    const authUser = await authComponent.safeGetAuthUser(ctx);
    let donorUserId: Id<"users"> | undefined;
    if (authUser) {
      const user = await ctx.runQuery(internal.donations.getUserByAuthUserId, {
        authUserId: authUser._id,
      });
      donorUserId = user?._id;
    }

    // Create the PENDING row before calling SasaPay — we want a record on
    // our side even if the request below fails outright.
    const donationId: Id<"donations"> = await ctx.runMutation(
      internal.donations.createPendingDonation,
      {
        fundraiserId: args.fundraiserId,
        grossAmount: args.grossAmount,
        currency: "KES",
        message: args.message,
        isAnonymous: args.isAnonymous,
        donorUserId,
        donorName: args.donorName,
        donorEmail: args.donorEmail,
        donorPhone: args.donorPhone,
        source: args.source,
        acceptedLegal: true,
      },
    );

    const accessToken: string = await ctx.runAction(
      internal.sasapay.getSasaPayAccessToken,
      {},
    );

    const merchantCode = process.env.SASAPAY_MERCHANT_CODE;
    const callbackUrl = process.env.SASAPAY_CALLBACK_URL;
    const baseUrl =
      process.env.SASAPAY_BASE_URL ?? "https://sandbox.sasapay.app";

    if (!merchantCode || !callbackUrl) {
      throw new Error(
        "Missing SASAPAY_MERCHANT_CODE / SASAPAY_CALLBACK_URL — set them with `npx convex env set`.",
      );
    }

    // Land the donor back on the fundraiser they just supported, on
    // whichever domain they actually started from — not a separate
    // confirmation page, and not a hardcoded single domain. The page
    // there is responsible for checking the donation's real status (once
    // getDonationStatus exists), so success and failure can point at the
    // same place.
    const returnOrigin = resolveReturnOrigin(args.origin);
    const returnUrl = `${returnOrigin}/fundraiser/${args.fundraiserId}?donation=${donationId}`;

    // The Checkout API is a hosted page — SasaPayWalletEnabled/MpesaEnabled/
    // CardEnabled/AirtelEnabled control which options the donor sees there,
    // not which one gets used. Reference carries our donationId through so
    // it's traceable on SasaPay's side too.
    const response = await fetch(`${baseUrl}/api/v1/payments/card-payments/`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        MerchantCode: merchantCode,
        Amount: args.grossAmount.toFixed(2),
        Reference: donationId,
        Description: "Donation",
        Currency: "KES",
        PayerEmail: args.donorEmail,
        CallbackUrl: callbackUrl,
        SuccessUrl: returnUrl,
        FailureUrl: returnUrl,
        SasaPayWalletEnabled: true,
        MpesaEnabled: true,
        CardEnabled: true,
        AirtelEnabled: true,
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      await ctx.runMutation(internal.donations.markDonationFailed, {
        donationId,
        status: "FAILED",
        failureReason: `SasaPay checkout request failed (${response.status}): ${body}`,
      });
      throw new Error("Could not start checkout. Please try again.");
    }

    const data = (await response.json()) as {
      status?: boolean;
      MerchantRequestID?: string;
      CheckoutRequestID?: string;
      // SasaPay's docs confirm the response says "redirect the customer to
      // the given checkout url" but the truncated example didn't show the
      // exact field name for it — check your actual sandbox response and
      // correct this key if it comes back differently.
      CheckoutUrl?: string;
      ResponseDescription?: string;
    };

    if (!data.status || !data.CheckoutRequestID) {
      await ctx.runMutation(internal.donations.markDonationFailed, {
        donationId,
        status: "FAILED",
        failureReason:
          data.ResponseDescription ??
          "SasaPay did not return a checkout request.",
      });
      throw new Error("Could not start checkout. Please try again.");
    }

    // Attach SasaPay's correlation IDs so the webhook can find this row
    // when the result comes back asynchronously.
    await ctx.runMutation(internal.donations.attachProviderIds, {
      donationId,
      merchantRequestId: data.MerchantRequestID,
      checkoutRequestId: data.CheckoutRequestID,
    });

    if (!data.CheckoutUrl) {
      throw new Error(
        "SasaPay response didn't include a checkout URL — check the field name against your actual sandbox response.",
      );
    }

    // Increment only on success
    await ctx.runMutation(internal.lib.rateLimit.increment, {
      key: emailKey,
    });

    return { donationId, checkoutUrl: data.CheckoutUrl };
  },
});

export const createPendingDonation = internalMutation({
  args: {
    fundraiserId: v.id("fundraisers"),
    grossAmount: v.number(),
    currency: v.union(v.literal("KES")),
    message: v.optional(v.string()),
    isAnonymous: v.boolean(),
    donorUserId: v.optional(v.id("users")),
    donorName: v.optional(v.string()),
    donorEmail: v.optional(v.string()),
    donorPhone: v.optional(v.string()),
    source: v.optional(donationSourceValidator),
    // Set only by the Paystack checkout. It is chosen before Paystack is
    // called and saved with the donation, so a notification that arrives
    // before the checkout call returns can still find it. It also marks the
    // donation as a Paystack one.
    paystackReference: v.optional(v.string()),
    // Set by the checkouts once they have checked the donor's tick; this only
    // writes down when. It is never taken from the donor's own request.
    acceptedLegal: v.optional(v.boolean()),
    // paymentMethod is NOT collected here — with the hosted Checkout API,
    // the donor picks their method on SasaPay's page, so it's only known
    // once the callback reports it. See markDonationCompleted below.
  },
  handler: async (ctx, args) => {
    if (args.grossAmount <= 0) {
      throw new Error("Donation amount must be greater than 0.");
    }

    // Refuse a missing or closed fundraiser here, in the transaction that
    // creates the donation, before anything is sent to the payment provider.
    await assertAcceptsDonations(ctx, args.fundraiserId);

    const platformFeeAmount = roundToCents(
      args.grossAmount * PLATFORM_FEE_RATE,
    );
    const netAmount = roundToCents(args.grossAmount - platformFeeAmount);

    const now = Date.now();
    const donationId = await ctx.db.insert("donations", {
      fundraiserId: args.fundraiserId,
      donorUserId: args.donorUserId,
      // What the donor typed, tidied: it is shown on the fundraiser (see
      // packages/shared/src/donation-activity.ts), so an email or phone number typed in the
      // name box is dropped here.
      donorName: normalizeDonorName(args.donorName),
      donorEmail: args.donorEmail,
      donorPhone: args.donorPhone,
      isAnonymous: args.isAnonymous,
      grossAmount: args.grossAmount,
      currency: args.currency,
      message: args.message,
      source: args.source,
      ...(args.acceptedLegal === true ? legalAcceptance(now) : {}),
      ...(args.paystackReference !== undefined
        ? {
            provider: "PAYSTACK" as const,
            paystackReference: args.paystackReference,
          }
        : {}),
      platformFeeRate: PLATFORM_FEE_RATE,
      platformFeeAmount,
      netAmount,
      status: "PENDING",
      payoutStatus: "NOT_YET_PAYABLE",
      createdAt: now,
      updatedAt: now,
    });

    return donationId;
  },
});

export const attachProviderIds = internalMutation({
  args: {
    donationId: v.id("donations"),
    merchantRequestId: v.optional(v.string()),
    checkoutRequestId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.patch(args.donationId, {
      merchantRequestId: args.merchantRequestId,
      checkoutRequestId: args.checkoutRequestId,
      updatedAt: Date.now(),
    });
  },
});

export const getDonationByCheckoutRequestId = internalQuery({
  args: { checkoutRequestId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("donations")
      .withIndex("by_checkoutRequestId", (q) =>
        q.eq("checkoutRequestId", args.checkoutRequestId),
      )
      .unique();
  },
});

export const markDonationCompleted = internalMutation({
  args: {
    donationId: v.id("donations"),
    providerTransactionCode: v.optional(v.string()),
    providerPayload: v.optional(v.string()),
    // Paystack's own number for the payment, and what Paystack charged for it
    // (in shillings). Only the Paystack path sends them.
    paystackTransactionId: v.optional(v.string()),
    gatewayFeeAmount: v.optional(v.number()),
    // Filled in here instead of at creation — see the note on
    // createPendingDonation above.
    paymentMethod: v.optional(
      v.union(
        v.literal("SASAPAY_WALLET"),
        v.literal("MPESA"),
        v.literal("AIRTEL_MONEY"),
        v.literal("CARD"),
        v.literal("BANK"),
      ),
    ),
  },
  handler: async (ctx, args) => {
    const donation = await ctx.db.get(args.donationId);
    if (!donation) {
      throw new Error(`Donation ${args.donationId} not found.`);
    }

    // Webhooks get redelivered — this stops a duplicate "success" callback
    // from crediting the fundraiser twice for the same donation. A refunded
    // donation is finished too: a late callback must not bring it back.
    if (donation.status === "COMPLETED" || donation.status === "REFUNDED") {
      return;
    }

    const now = Date.now();

    await ctx.db.patch(args.donationId, {
      status: "COMPLETED",
      payoutStatus: "PENDING_PAYOUT",
      providerTransactionCode: args.providerTransactionCode,
      providerPayload: args.providerPayload,
      paymentMethod: args.paymentMethod,
      ...(args.paystackTransactionId !== undefined
        ? { paystackTransactionId: args.paystackTransactionId }
        : {}),
      ...(args.gatewayFeeAmount !== undefined
        ? { gatewayFeeAmount: args.gatewayFeeAmount }
        : {}),
      completedAt: now,
      updatedAt: now,
    });

    await creditCompletedDonation(
      ctx,
      donation.fundraiserId,
      donation.grossAmount,
      now,
    );
    await recordCompletedDonation(ctx, args.donationId, now);

    // Tell the organization's webhooks, if it has any. Scheduled rather than
    // called so that nothing about webhooks can hold up or undo recording a
    // payment; the early return above keeps a redelivered callback from
    // queueing a second event.
    await ctx.scheduler.runAfter(
      0,
      internal.webhookDelivery.enqueueDonationCompleted,
      { donationId: args.donationId },
    );

    // And the donor's receipt, the same way: a separate step, so email can
    // never touch the payment.
    await ctx.scheduler.runAfter(0, internal.receipts.queueReceipt, {
      donationId: args.donationId,
    });

    // And the person running the fundraiser hears about it, the same way.
    await ctx.scheduler.runAfter(
      0,
      internal.notificationEmails.queueDonationReceived,
      { donationId: args.donationId },
    );
  },
});

export const markDonationFailed = internalMutation({
  args: {
    donationId: v.id("donations"),
    status: v.union(v.literal("FAILED"), v.literal("CANCELLED")),
    failureReason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const donation = await ctx.db.get(args.donationId);
    if (!donation) {
      throw new Error(`Donation ${args.donationId} not found.`);
    }

    // Don't clobber a COMPLETED (or since refunded) donation if a stale
    // failure callback arrives after a success one already landed.
    if (donation.status === "COMPLETED" || donation.status === "REFUNDED") {
      return;
    }

    await ctx.db.patch(args.donationId, {
      status: args.status,
      failureReason: args.failureReason,
      updatedAt: Date.now(),
    });
  },
});

export const getDonationStatus = query({
  args: { donationId: v.id("donations") },
  handler: async (ctx, args) => {
    const donation = await ctx.db.get(args.donationId);
    if (!donation) {
      return null;
    }

    return {
      status: donation.status,
      grossAmount: donation.grossAmount,
      currency: donation.currency,
      paymentMethod: donation.paymentMethod,
      provider: donation.provider,
      checkoutRequestId: donation.checkoutRequestId,
      failureReason: donation.failureReason,
      completedAt: donation.completedAt,
    };
  },
});
