import { describe, expect, it } from "vitest";
import {
  isPaystackMoneyBackEvent,
  isPaystackRefundOrDisputeEvent,
  parsePaystackRefund,
  paystackRefundVerdict,
} from "./lib/paystackRefunds";

// A KES 800 donation: Paystack counts in cents, so 80000.
const donation = { grossAmount: 800, currency: "KES" as const };

// The shape of Paystack's documented refund notification.
const refundData = (over: Record<string, unknown> = {}) => ({
  status: "processed",
  transaction_reference: "gu-ref-0001",
  refund_reference: "RF-77",
  amount: "80000",
  currency: "KES",
  processor: "mpesa",
  customer: { first_name: "A", last_name: "B", email: "a@example.test" },
  integration: 100032,
  domain: "test",
  ...over,
});

const disputeData = (over: Record<string, unknown> = {}) => ({
  id: 4411,
  status: "resolved",
  resolution: "merchant-accepted",
  refund_amount: 80000,
  currency: "KES",
  transaction: { id: 9001, reference: "gu-ref-0001", amount: 80000 },
  ...over,
});

describe("which events are refunds or disputes", () => {
  it("knows all eight, and nothing else", () => {
    for (const name of [
      "refund.pending",
      "refund.processing",
      "refund.needs-attention",
      "refund.failed",
      "refund.processed",
      "charge.dispute.create",
      "charge.dispute.remind",
      "charge.dispute.resolve",
    ]) {
      expect(isPaystackRefundOrDisputeEvent(name)).toBe(true);
    }
    for (const name of [
      "charge.success",
      "transfer.success",
      "refund",
      "refund.processed.extra",
    ]) {
      expect(isPaystackRefundOrDisputeEvent(name)).toBe(false);
    }
  });

  it("says only two of them mean the donor has the money back", () => {
    expect(isPaystackMoneyBackEvent("refund.processed")).toBe(true);
    expect(isPaystackMoneyBackEvent("charge.dispute.resolve")).toBe(true);
    for (const name of [
      "refund.pending",
      "refund.processing",
      "refund.failed",
      "refund.needs-attention",
      "charge.dispute.create",
      "charge.dispute.remind",
    ]) {
      expect(isPaystackMoneyBackEvent(name)).toBe(false);
    }
  });
});

describe("reading a refund", () => {
  it("reads the documented payload", () => {
    expect(parsePaystackRefund("refund.processed", refundData())).toEqual({
      kind: "REFUND",
      transactionReference: "gu-ref-0001",
      providerRefundId: "RF-77",
      status: "processed",
      resolution: null,
      amount: 80000,
      currency: "KES",
    });
  });

  it("finds the payment under transaction.reference when that is where it is", () => {
    const parsed = parsePaystackRefund(
      "refund.processed",
      refundData({
        transaction_reference: undefined,
        transaction: { reference: "gu-ref-0002" },
      }),
    );
    expect(parsed.transactionReference).toBe("gu-ref-0002");
  });

  it("takes the amount as a number or a string of digits", () => {
    expect(
      parsePaystackRefund("refund.processed", refundData({ amount: 80000 }))
        .amount,
    ).toBe(80000);
    expect(
      parsePaystackRefund("refund.processed", refundData({ amount: "80000" }))
        .amount,
    ).toBe(80000);
  });

  it("doesn't guess an amount that isn't a plain, non-negative number", () => {
    for (const amount of ["", "abc", "-5", -5, null, undefined, {}, NaN]) {
      expect(
        parsePaystackRefund("refund.processed", refundData({ amount })).amount,
      ).toBeNull();
    }
  });

  it("does not use the amount of the payment as the amount refunded", () => {
    const parsed = parsePaystackRefund(
      "refund.processed",
      refundData({ amount: undefined, transaction: { amount: 80000 } }),
    );
    expect(parsed.amount).toBeNull();
  });

  it("has a null refund id when Paystack sends none", () => {
    expect(
      parsePaystackRefund(
        "refund.processed",
        refundData({ refund_reference: null }),
      ).providerRefundId,
    ).toBeNull();
  });

  it("falls back to the notification's own id for the refund id", () => {
    expect(
      parsePaystackRefund(
        "refund.processed",
        refundData({ refund_reference: null, id: 55 }),
      ).providerRefundId,
    ).toBe("55");
  });

  it("copes with a payload that is missing everything", () => {
    expect(parsePaystackRefund("refund.processed", {})).toEqual({
      kind: "REFUND",
      transactionReference: null,
      providerRefundId: null,
      status: null,
      resolution: null,
      amount: null,
      currency: null,
    });
    // A transaction that isn't an object, or isn't there, is no reference.
    expect(
      parsePaystackRefund("refund.processed", { transaction: "gu-ref-1" })
        .transactionReference,
    ).toBeNull();
    expect(
      parsePaystackRefund("refund.processed", { transaction: [1, 2] })
        .transactionReference,
    ).toBeNull();
  });

  it("upper-cases the currency and lower-cases the status, and keeps text short", () => {
    const parsed = parsePaystackRefund(
      "refund.processed",
      refundData({
        currency: "kes",
        status: "Processed",
        transaction_reference: "x".repeat(500),
      }),
    );
    expect(parsed.currency).toBe("KES");
    expect(parsed.status).toBe("processed");
    expect(parsed.transactionReference).toHaveLength(100);
  });
});

describe("reading a dispute", () => {
  it("reads the dispute's id, resolution and the payment it is about", () => {
    expect(
      parsePaystackRefund("charge.dispute.resolve", disputeData()),
    ).toEqual({
      kind: "DISPUTE",
      transactionReference: "gu-ref-0001",
      providerRefundId: "4411",
      status: "resolved",
      resolution: "merchant-accepted",
      amount: 80000,
      currency: "KES",
    });
  });

  it("takes the amount from refund_amount, not from the payment", () => {
    const parsed = parsePaystackRefund(
      "charge.dispute.resolve",
      disputeData({ refund_amount: undefined, amount: 80000 }),
    );
    expect(parsed.amount).toBeNull();
  });

  it("falls back to the payment's currency", () => {
    const parsed = parsePaystackRefund(
      "charge.dispute.resolve",
      disputeData({
        currency: undefined,
        transaction: { reference: "gu-ref-0001", currency: "kes" },
      }),
    );
    expect(parsed.currency).toBe("KES");
  });
});

describe("what a refund notification does to a donation", () => {
  const verdict = (data: Record<string, unknown>, event = "refund.processed") =>
    paystackRefundVerdict(event, parsePaystackRefund(event, data), donation);

  it("records a refund of the whole payment", () => {
    expect(verdict(refundData())).toBe("APPLY");
  });

  it("records one that is more than the payment", () => {
    expect(verdict(refundData({ amount: "90000" }))).toBe("APPLY");
  });

  it("leaves a part-refund to a person, since a donation can't be split", () => {
    expect(verdict(refundData({ amount: "79999" }))).toBe("CHECK");
    expect(verdict(refundData({ amount: "40000" }))).toBe("CHECK");
    expect(verdict(refundData({ amount: "0" }))).toBe("CHECK");
  });

  it("leaves it to a person when the amount or currency isn't stated", () => {
    expect(verdict(refundData({ amount: undefined }))).toBe("CHECK");
    expect(verdict(refundData({ currency: undefined }))).toBe("CHECK");
  });

  it("leaves it to a person when the currency is a different one", () => {
    expect(verdict(refundData({ currency: "NGN" }))).toBe("CHECK");
  });

  it("leaves it to a person when a processed refund says it isn't", () => {
    expect(verdict(refundData({ status: "failed" }))).toBe("CHECK");
    expect(verdict(refundData({ status: "pending" }))).toBe("CHECK");
  });

  it("is fine with a processed refund that doesn't repeat its status", () => {
    expect(verdict(refundData({ status: undefined }))).toBe("APPLY");
  });

  it("ignores every other event", () => {
    for (const name of [
      "refund.pending",
      "refund.processing",
      "refund.failed",
      "refund.needs-attention",
      "charge.dispute.create",
      "charge.dispute.remind",
    ]) {
      expect(verdict(refundData(), name)).toBe("IGNORE");
    }
  });
});

describe("what a settled dispute does to a donation", () => {
  const verdict = (data: Record<string, unknown>) =>
    paystackRefundVerdict(
      "charge.dispute.resolve",
      parsePaystackRefund("charge.dispute.resolve", data),
      donation,
    );

  it("records one that was accepted, by us or automatically", () => {
    expect(verdict(disputeData({ resolution: "merchant-accepted" }))).toBe(
      "APPLY",
    );
    expect(verdict(disputeData({ resolution: "auto-accepted" }))).toBe("APPLY");
    expect(verdict(disputeData({ resolution: "Merchant-Accepted" }))).toBe(
      "APPLY",
    );
  });

  it("leaves a dispute that was declined alone: the donor didn't get the money", () => {
    expect(verdict(disputeData({ resolution: "declined" }))).toBe("IGNORE");
  });

  it("leaves it to a person when it ended in a way we don't know", () => {
    expect(verdict(disputeData({ resolution: "pending" }))).toBe("CHECK");
    expect(verdict(disputeData({ resolution: "accepted" }))).toBe("CHECK");
    expect(verdict(disputeData({ resolution: undefined }))).toBe("CHECK");
  });

  it("takes a missing amount as the whole payment, but a stated one has to be", () => {
    expect(verdict(disputeData({ refund_amount: undefined }))).toBe("APPLY");
    expect(verdict(disputeData({ refund_amount: 80000 }))).toBe("APPLY");
    expect(verdict(disputeData({ refund_amount: 79999 }))).toBe("CHECK");
    expect(verdict(disputeData({ refund_amount: 0 }))).toBe("CHECK");
  });

  it("leaves it to a person when it is in a different currency", () => {
    expect(verdict(disputeData({ currency: "USD" }))).toBe("CHECK");
  });
});
