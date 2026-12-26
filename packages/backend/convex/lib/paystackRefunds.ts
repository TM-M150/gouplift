import type { Doc } from "../_generated/dataModel";
import { toPaystackAmount } from "./paystack";

// Reads Paystack's refund and dispute notifications. Pure, so the odd shapes
// can be tested without a database.
//
// The events, and what GoUplift does with each (see paystackWebhook.ts):
//   refund.processed         the money is back with the donor: recorded
//   refund.failed            Paystack couldn't send it: a person looks
//   refund.needs-attention   the same
//   refund.pending / .processing   not final: ignored
//   charge.dispute.create / .remind   a chargeback was opened: staff are told
//   charge.dispute.resolve   settled: recorded when the donor got the money
//
// Paystack documents the refund payload (transaction_reference, refund_reference,
// amount as a string of subunits, currency) but not every dispute field, and
// other integrations report that some fields move between events, so every
// field is read leniently and anything that can't be confirmed is handed to a
// person instead of being recorded.

export const PAYSTACK_REFUND_EVENT_TYPES = [
  "refund.pending",
  "refund.processing",
  "refund.needs-attention",
  "refund.failed",
  "refund.processed",
] as const;

export const PAYSTACK_DISPUTE_EVENT_TYPES = [
  "charge.dispute.create",
  "charge.dispute.remind",
  "charge.dispute.resolve",
] as const;

/** Any refund or dispute notification, including the ones that are ignored. */
export function isPaystackRefundOrDisputeEvent(eventType: string): boolean {
  return (
    (PAYSTACK_REFUND_EVENT_TYPES as readonly string[]).includes(eventType) ||
    (PAYSTACK_DISPUTE_EVENT_TYPES as readonly string[]).includes(eventType)
  );
}

/** The two notifications after which the donor has the money back. */
export function isPaystackMoneyBackEvent(eventType: string): boolean {
  return (
    eventType === "refund.processed" || eventType === "charge.dispute.resolve"
  );
}

export interface ParsedPaystackRefund {
  kind: "REFUND" | "DISPUTE";
  /** The payment it is about: the reference GoUplift gave Paystack. */
  transactionReference: string | null;
  /** Paystack's id for the refund or the dispute itself. */
  providerRefundId: string | null;
  /** The refund's own status (refund events only). */
  status: string | null;
  /** How a dispute ended: "merchant-accepted", "declined", ... */
  resolution: string | null;
  /** What went back to the donor, in subunits (cents). Null when not stated. */
  amount: number | null;
  currency: string | null;
}

const MAX_TEXT_LENGTH = 100;

function text(value: unknown): string | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, MAX_TEXT_LENGTH) : null;
}

/** Paystack sends amounts as numbers or as strings of digits. */
function subunits(value: unknown): number | null {
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

export function parsePaystackRefund(
  eventType: string,
  data: Record<string, unknown>,
): ParsedPaystackRefund {
  const kind = eventType.startsWith("charge.dispute.") ? "DISPUTE" : "REFUND";
  const transaction = record(data.transaction);

  // A dispute's amount back to the donor is `refund_amount`; a refund's is
  // `amount`.
  const amount = subunits(
    kind === "DISPUTE" ? data.refund_amount : data.amount,
  );

  return {
    kind,
    transactionReference:
      text(data.transaction_reference) ?? text(transaction.reference),
    providerRefundId:
      kind === "DISPUTE"
        ? text(data.id)
        : (text(data.refund_reference) ?? text(data.id)),
    status: text(data.status)?.toLowerCase() ?? null,
    resolution: text(data.resolution)?.toLowerCase() ?? null,
    amount,
    currency:
      (text(data.currency) ?? text(transaction.currency))?.toUpperCase() ??
      null,
  };
}

/** Paystack's words for a dispute the merchant lost or gave up on. */
const DISPUTE_LOST = /^(merchant|auto)-accepted$/;

/**
 * What a notification that says the donor got money back should do to the
 * donation.
 *  - APPLY: the whole payment went back; record the refund.
 *  - IGNORE: nothing was lost (a dispute Paystack ruled in our favour).
 *  - CHECK: it can't be confirmed to be the whole payment, or it says
 *    something we don't understand; a person decides. GoUplift can't split a
 *    donation, so a part-refund is never applied.
 */
export type PaystackRefundVerdict = "APPLY" | "IGNORE" | "CHECK";

export function paystackRefundVerdict(
  eventType: string,
  refund: ParsedPaystackRefund,
  donation: Pick<Doc<"donations">, "grossAmount" | "currency">,
): PaystackRefundVerdict {
  const paid = toPaystackAmount(donation.grossAmount);
  const currencyMatches =
    refund.currency === null ||
    refund.currency === donation.currency.toUpperCase();

  if (eventType === "charge.dispute.resolve") {
    if (refund.resolution === "declined") return "IGNORE";
    if (refund.resolution === null || !DISPUTE_LOST.test(refund.resolution)) {
      return "CHECK";
    }
    // Paystack takes the whole payment back from a dispute that was accepted,
    // so a missing amount is taken as the whole. One that is stated must say so.
    if (!currencyMatches) return "CHECK";
    if (refund.amount !== null && refund.amount < paid) return "CHECK";
    return "APPLY";
  }

  if (eventType === "refund.processed") {
    // A refund event that says it is not processed contradicts itself.
    if (refund.status !== null && refund.status !== "processed") return "CHECK";
    // A refund has to state what it gave back, and in which currency.
    if (refund.amount === null || refund.currency === null) return "CHECK";
    if (!currencyMatches) return "CHECK";
    return refund.amount >= paid ? "APPLY" : "CHECK";
  }

  return "IGNORE";
}
