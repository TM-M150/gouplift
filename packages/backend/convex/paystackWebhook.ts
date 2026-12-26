import { v } from "convex/values";
import { httpAction, internalQuery, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { PaystackNotConfiguredError, getPaystackConfig } from "./lib/paystack";
import {
  isPaystackRefundOrDisputeEvent,
  parsePaystackRefund,
} from "./lib/paystackRefunds";
import { settlePaystackPayment } from "./lib/paystackSettle";
import {
  parsePaystackEvent,
  verifyPaystackSignature,
  type PaystackEvent,
} from "./lib/paystackWebhook";
import { describeError, reportProblem } from "./lib/systemAlerts";

// What Paystack tells us goes in at /paystack/webhook (see http.ts). Paystack
// sends the notification again, every few minutes and then hourly for about
// three days, until we answer 200, so the rule here is the one SasaPay and
// PayPal use: a notification we couldn't deal with gets an error answer, and
// one we have dealt with (or can never deal with) gets a 200.
//
// A notification only starts the check. Before anything is recorded we ask
// Paystack itself what became of the payment, and only its answer counts: a
// forged or replayed "success" can't credit anyone, and the answer brings the
// amount, Paystack's fee and the channel, which the notification may not.

const ok = () => new Response("OK", { status: 200 });

// Paystack doesn't document a failure event for every way of paying. If it
// sends one it is settled the same way as a success, by asking Paystack.
const CHARGE_EVENTS = new Set(["charge.success", "charge.failed"]);

export const paystackWebhook = httpAction(async (ctx, request) => {
  const rawBody = new Uint8Array(await request.arrayBuffer());

  const check = await verifyPaystackSignature({
    rawBody,
    signedHeader: request.headers.get("paystack-signature"),
    legacyHeader: request.headers.get("x-paystack-signature"),
    signingSecret: process.env.PAYSTACK_WEBHOOK_SIGNING_SECRET?.trim() || null,
    secretKey: getPaystackConfig()?.secretKey ?? null,
    nowMs: Date.now(),
  });
  if (!check.valid) {
    await reportProblem(
      ctx,
      check.reason === "not_configured"
        ? { kind: "PAYSTACK_NOT_CONFIGURED", detail: check.detail }
        : { kind: "PAYSTACK_WEBHOOK_REJECTED", detail: check.detail },
    );
    return new Response("Invalid signature", { status: 401 });
  }

  const event = parsePaystackEvent(new TextDecoder().decode(rawBody));
  if (!event) {
    await reportProblem(ctx, {
      kind: "PAYSTACK_WEBHOOK_FAILED",
      detail: "A signed notification wasn't in the expected shape.",
    });
    return new Response("Invalid notification", { status: 400 });
  }

  // From here it is Paystack's notification. If we fail to handle it, record
  // that and fail the same way, so Paystack sends it again.
  try {
    return await handlePaystackEvent(ctx, event);
  } catch (error) {
    const reference =
      typeof event.data.reference === "string"
        ? event.data.reference
        : (parsePaystackRefund(event.event, event.data).transactionReference ??
          undefined);
    await reportProblem(
      ctx,
      error instanceof PaystackNotConfiguredError
        ? { kind: "PAYSTACK_NOT_CONFIGURED", detail: describeError(error) }
        : {
            kind: "PAYSTACK_WEBHOOK_FAILED",
            reference,
            detail: `${event.event}: ${describeError(error)}`,
          },
    );
    throw error;
  }
});

async function handlePaystackEvent(
  ctx: ActionCtx,
  event: PaystackEvent,
): Promise<Response> {
  // Paystack sends many kinds of notification to one address. Refunds and
  // disputes are recorded below; the rest (transfers) have their own steps.
  if (isPaystackRefundOrDisputeEvent(event.event)) {
    return await handleRefundOrDispute(ctx, event);
  }
  if (!CHARGE_EVENTS.has(event.event)) return ok();

  const reference =
    typeof event.data.reference === "string" ? event.data.reference : null;
  if (!reference) {
    // Only the field names are recorded, never the values.
    await reportProblem(ctx, {
      kind: "PAYSTACK_WEBHOOK_FAILED",
      detail: `The ${event.event} notification had no reference. Fields it had: ${Object.keys(
        event.data,
      )
        .slice(0, 20)
        .join(", ")}.`,
    });
    return new Response("Missing reference", { status: 400 });
  }

  const donation = await ctx.runQuery(
    internal.paystackWebhook.getDonationByReference,
    { reference },
  );

  if (!donation) {
    // A failed payment with no donation is harmless. A successful one means a
    // donor has paid and nothing was recorded, which is worth a person looking
    // at; answering 200 means Paystack won't send it again.
    if (event.event === "charge.success") {
      await reportProblem(ctx, {
        kind: "PAYSTACK_PAYMENT_UNMATCHED",
        reference,
        detail: `Reference ${reference}.`,
      });
    }
    return ok();
  }

  // Repeats are normal. A finished donation needs nothing, not even the call
  // to Paystack. (A failed one isn't finished: a donor can try again on the
  // same checkout and pay.)
  if (donation.status === "COMPLETED" || donation.status === "REFUNDED") {
    return ok();
  }

  await settlePaystackPayment(ctx, {
    donation,
    reference,
    trigger: event.event,
  });
  // Every outcome is a 200: what is left for a person to look at has been
  // reported, and Paystack saying it again wouldn't change it.
  return ok();
}

// A refund or dispute is recorded by us only once the donor has the money
// back. Everything else here is either ignored or put in front of a person.
// Every answer is a 200: what needs a person has been reported, and Paystack
// sending it again wouldn't change it. (A failure while recording is thrown,
// and so is answered with an error, by the caller.)
const REFUND_PROBLEMS: Partial<Record<string, string>> = {
  not_found: "No donation has this reference, so it may not be one of ours.",
  not_completed:
    "The donation never completed, so there is nothing to take back.",
  partial_or_unclear:
    "It isn't clearly the whole payment, or it says something we couldn't read, so it wasn't recorded.",
};

async function handleRefundOrDispute(
  ctx: ActionCtx,
  event: PaystackEvent,
): Promise<Response> {
  const refund = parsePaystackRefund(event.event, event.data);
  const reference =
    refund.transactionReference ?? refund.providerRefundId ?? undefined;
  const payment = reference
    ? `Payment ${reference}.`
    : "The notification didn't say which payment; find it in the Paystack dashboard.";

  switch (event.event) {
    // Opened, or Paystack reminding us it is still open (every few hours).
    case "charge.dispute.create":
    case "charge.dispute.remind":
      await reportProblem(ctx, {
        kind: "PAYSTACK_DISPUTE",
        reference,
        detail: `A card payment was disputed. ${payment}`,
      });
      return ok();

    case "refund.failed":
    case "refund.needs-attention":
      await reportProblem(ctx, {
        kind: "PAYSTACK_REFUND_CHECK",
        reference,
        detail:
          event.event === "refund.failed"
            ? `Paystack couldn't send a refund, so the donor hasn't been paid back. ${payment}`
            : `Paystack needs something from you to finish a refund. ${payment}`,
      });
      return ok();

    case "refund.processed":
    case "charge.dispute.resolve": {
      const outcome = await ctx.runMutation(
        internal.refunds.applyPaystackRefund,
        { eventType: event.event, data: event.data },
      );
      const problem = REFUND_PROBLEMS[outcome];
      if (problem) {
        await reportProblem(ctx, {
          kind: "PAYSTACK_REFUND_CHECK",
          reference,
          detail: `${event.event}. ${problem} ${payment}`,
        });
      }
      return ok();
    }

    // Pending and processing: not final, and the final one is on its way.
    default:
      return ok();
  }
}

export const getDonationByReference = internalQuery({
  args: { reference: v.string() },
  handler: async (ctx, args) => {
    const donation = await ctx.db
      .query("donations")
      .withIndex("by_paystackReference", (q) =>
        q.eq("paystackReference", args.reference),
      )
      .unique();
    if (!donation) return null;
    return {
      _id: donation._id,
      status: donation.status,
      grossAmount: donation.grossAmount,
      currency: donation.currency,
    };
  },
});
