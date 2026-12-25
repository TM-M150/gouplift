import type { Id } from "../_generated/dataModel";
import type { ActionCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import {
  fromPaystackAmount,
  mapPaystackChannel,
  toPaystackAmount,
  verifyPaystackTransaction,
} from "./paystack";
import { reportProblem } from "./systemAlerts";

// What becomes of a Paystack payment once someone asks Paystack about it. The
// notification Paystack sends, the donor coming back to the site, and the check
// that runs every few minutes all end up here, so they can't disagree about
// what counts as paid.
//
// Only Paystack's own answer counts, never what the caller was told: a forged
// or replayed "success" can't credit anyone, and the answer brings the amount,
// Paystack's fee and the channel.

export type SettleOutcome =
  /** Paid and recorded (or already recorded). */
  | "RECORDED"
  /** Paystack says it failed, and the donation now says so too. */
  | "FAILED"
  /** Not finished yet: the donor hasn't paid, or is still paying. */
  | "STILL_PENDING"
  /** Paystack's answer doesn't fit the donation. Left alone, staff alerted. */
  | "NEEDS_REVIEW";

export async function settlePaystackPayment(
  ctx: ActionCtx,
  args: {
    donation: {
      _id: Id<"donations">;
      grossAmount: number;
      currency: "KES";
    };
    reference: string;
    /** What asked, kept in the stored record: "charge.success", "verify", ... */
    trigger: string;
  },
): Promise<SettleOutcome> {
  const { donation, reference, trigger } = args;

  const charge = await verifyPaystackTransaction(reference);
  if (charge.reference !== reference) {
    await reportProblem(ctx, {
      kind: "PAYSTACK_WEBHOOK_FAILED",
      reference,
      detail: "Paystack's answer was about a different payment reference.",
    });
    return "NEEDS_REVIEW";
  }

  if (charge.status === "failed") {
    await ctx.runMutation(internal.donations.markDonationFailed, {
      donationId: donation._id,
      status: "FAILED",
      failureReason:
        charge.gatewayResponse ?? "Paystack reported that the payment failed.",
    });
    return "FAILED";
  }

  // Anything but success or failure (abandoned, pending, ongoing, ...) isn't an
  // ending yet. The donation stays as it is, and a later check settles it.
  if (charge.status !== "success") return "STILL_PENDING";

  // Whatever the donor was asked to pay is what we recorded, so anything else
  // isn't this donation's money. It is left pending for a person to look at,
  // not credited, and not retried: asking again won't change what was paid.
  if (
    charge.currency !== donation.currency ||
    charge.amountSubunits !== toPaystackAmount(donation.grossAmount)
  ) {
    await reportProblem(ctx, {
      kind: "PAYSTACK_WEBHOOK_FAILED",
      reference: charge.reference,
      detail: `Paystack says ${charge.currency} ${fromPaystackAmount(charge.amountSubunits)} was paid, but donation ${donation._id} is for ${donation.currency} ${donation.grossAmount}. It was not recorded.`,
    });
    return "NEEDS_REVIEW";
  }

  await ctx.runMutation(internal.donations.markDonationCompleted, {
    donationId: donation._id,
    // What staff search for in the Paystack dashboard.
    providerTransactionCode: charge.reference,
    // Kept small on purpose: no names, emails or phone numbers.
    providerPayload: JSON.stringify({
      event: trigger,
      id: charge.id,
      reference: charge.reference,
      status: charge.status,
      amount: charge.amountSubunits,
      currency: charge.currency,
      channel: charge.channel,
      fees: charge.feesSubunits,
      paid_at: charge.paidAt,
    }),
    paymentMethod: mapPaystackChannel(charge),
    paystackTransactionId: charge.id,
    gatewayFeeAmount:
      charge.feesSubunits === null
        ? undefined
        : fromPaystackAmount(charge.feesSubunits),
  });
  return "RECORDED";
}
