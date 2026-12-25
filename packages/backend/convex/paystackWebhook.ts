import { v } from "convex/values";
import { httpAction, internalQuery, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { PaystackNotConfiguredError, getPaystackConfig } from "./lib/paystack";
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
        : undefined;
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
  // Paystack sends many kinds of notification to one address; the rest
  // (transfers, refunds, disputes) have their own steps.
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
