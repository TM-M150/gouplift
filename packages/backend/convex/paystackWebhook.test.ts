/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "./schema";
import type { Id } from "./_generated/dataModel";
import { figures, seedPayoutWorld, type T } from "./payouts.fixtures";

// The real auth component needs a running Better Auth deployment. These tests
// only need the routes to register, and `safeGetAuthUser` to exist.
vi.mock("./auth", () => ({
  authComponent: {
    safeGetAuthUser: async () => null,
    registerRoutes: () => {},
  },
  createAuth: () => ({}),
}));

const modules = import.meta.glob("./**/*.ts");

const SECRET_KEY = "sk_test_webhook_key";
const SIGNING_SECRET = "whsec_webhook_signing_secret";
const REFERENCE = "gu-ref-0001";
const NOW = new Date("2026-12-25T06:00:00Z");

const fetchMock = vi.fn();

// What Paystack's "verify transaction" answers with, unless a test changes it.
const verifyBody = (data: Record<string, unknown> = {}) => ({
  status: true,
  message: "Verification successful",
  data: {
    id: 4099260516,
    reference: REFERENCE,
    status: "success",
    amount: 80000,
    currency: "KES",
    channel: "mobile_money",
    fees: 1200,
    paid_at: "2026-12-25T05:59:30.000Z",
    gateway_response: "Successful",
    authorization: { bank: "M-PESA", channel: "mobile_money" },
    ...data,
  },
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const paystackCalls = () =>
  fetchMock.mock.calls.filter(([url]) =>
    String(url).startsWith("https://api.paystack.co"),
  );

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.stubEnv("PAYSTACK_SECRET_KEY", SECRET_KEY);
  vi.stubEnv("PAYSTACK_WEBHOOK_SIGNING_SECRET", SIGNING_SECRET);
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) =>
    String(url).startsWith("https://api.paystack.co")
      ? json(verifyBody())
      : json({}),
  );
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const encoder = new TextEncoder();

async function hmacSha512Hex(secret: string, message: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, encoder.encode(message)),
  );
  return Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function signedHeaders(
  body: string,
  secret = SIGNING_SECRET,
  t?: number,
) {
  const seconds = t ?? Math.floor(Date.now() / 1000);
  return {
    "Content-Type": "application/json",
    "Paystack-Signature": `t=${seconds},v1=whk_1:${await hmacSha512Hex(secret, `${seconds}.${body}`)}`,
  };
}

const event = (name = "charge.success", reference: string | null = REFERENCE) =>
  JSON.stringify({
    event: name,
    data: {
      ...(reference ? { reference } : {}),
      status: "success",
      amount: 80000,
      currency: "KES",
      channel: "mobile_money",
    },
  });

const world = () => seedPayoutWorld(convexTest(schema, modules));

async function pendingDonation(
  t: T,
  fundraiserId: Id<"fundraisers">,
  options: { reference?: string; gross?: number } = {},
) {
  const gross = options.gross ?? 800;
  return await t.run((ctx) =>
    ctx.db.insert("donations", {
      fundraiserId,
      isAnonymous: false,
      grossAmount: gross,
      currency: "KES",
      provider: "PAYSTACK",
      paystackReference: options.reference ?? REFERENCE,
      platformFeeRate: 0,
      platformFeeAmount: 0,
      netAmount: gross,
      status: "PENDING",
      payoutStatus: "NOT_YET_PAYABLE",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }),
  );
}

const post = (t: T, body: string, headers: Record<string, string>) =>
  t.fetch("/paystack/webhook", { method: "POST", body, headers });

const donationRow = (t: T, id: Id<"donations">) =>
  t.run((ctx) => ctx.db.get(id));

const alertKinds = (t: T) =>
  t.run(async (ctx) =>
    (await ctx.db.query("systemAlerts").collect()).map((row) => row.kind),
  );

const settle = (t: T) => t.finishAllScheduledFunctions(vi.runAllTimers);

describe("a payment Paystack confirms", () => {
  it("records the donation, with what Paystack says about it", async () => {
    const { t, ids } = await world();
    const donationId = await pendingDonation(t, ids.fundraiser);
    const body = event();

    const response = await post(t, body, await signedHeaders(body));
    await settle(t);

    expect(response.status).toBe(200);
    const donation = await donationRow(t, donationId);
    expect(donation).toMatchObject({
      status: "COMPLETED",
      payoutStatus: "PENDING_PAYOUT",
      providerTransactionCode: REFERENCE,
      paystackTransactionId: "4099260516",
      gatewayFeeAmount: 12,
      paymentMethod: "MPESA",
    });
    expect(JSON.parse(donation?.providerPayload ?? "{}")).toMatchObject({
      event: "charge.success",
      reference: REFERENCE,
      amount: 80000,
      fees: 1200,
    });
    expect(await alertKinds(t)).toEqual([]);
  });

  it("credits the fundraiser, and it is withdrawable at once", async () => {
    const { t, ids } = await world();
    await pendingDonation(t, ids.fundraiser);
    const body = event();

    await post(t, body, await signedHeaders(body));
    await settle(t);

    expect(await figures(t, ids.fundraiser)).toEqual({
      settledNet: 800,
      pendingNet: 0,
      reserved: 0,
      paid: 0,
    });
  });

  it("asks Paystack itself, with the secret key, before recording anything", async () => {
    const { t, ids } = await world();
    await pendingDonation(t, ids.fundraiser);
    const body = event();

    await post(t, body, await signedHeaders(body));

    const calls = paystackCalls();
    expect(calls).toHaveLength(1);
    expect(calls[0][0]).toBe(
      `https://api.paystack.co/transaction/verify/${REFERENCE}`,
    );
    expect(calls[0][1].headers.Authorization).toBe(`Bearer ${SECRET_KEY}`);
  });

  it("keeps no names, emails or phone numbers in the stored payload", async () => {
    const { t, ids } = await world();
    const donationId = await pendingDonation(t, ids.fundraiser);
    const body = JSON.stringify({
      event: "charge.success",
      data: {
        reference: REFERENCE,
        customer: { email: "donor@example.test", phone: "+254712345678" },
      },
    });

    await post(t, body, await signedHeaders(body));

    const payload = (await donationRow(t, donationId))?.providerPayload ?? "";
    expect(payload).not.toContain("donor@example.test");
    expect(payload).not.toContain("254712345678");
  });

  it("leaves the method blank when Paystack doesn't say which network", async () => {
    const { t, ids } = await world();
    const donationId = await pendingDonation(t, ids.fundraiser);
    fetchMock.mockImplementation(async () =>
      json(verifyBody({ authorization: {} })),
    );
    const body = event();

    await post(t, body, await signedHeaders(body));

    const donation = await donationRow(t, donationId);
    expect(donation?.status).toBe("COMPLETED");
    expect(donation?.paymentMethod).toBeUndefined();
  });

  it("records a card payment as a card", async () => {
    const { t, ids } = await world();
    const donationId = await pendingDonation(t, ids.fundraiser);
    fetchMock.mockImplementation(async () =>
      json(verifyBody({ channel: "card", authorization: { brand: "visa" } })),
    );
    const body = event();

    await post(t, body, await signedHeaders(body));

    expect((await donationRow(t, donationId))?.paymentMethod).toBe("CARD");
  });

  it("does nothing the second time Paystack says it, and doesn't ask again", async () => {
    const { t, ids } = await world();
    await pendingDonation(t, ids.fundraiser);
    const body = event();

    await post(t, body, await signedHeaders(body));
    const again = await post(t, body, await signedHeaders(body));
    await settle(t);

    expect(again.status).toBe(200);
    expect(paystackCalls()).toHaveLength(1);
    expect((await figures(t, ids.fundraiser)).settledNet).toBe(800);
  });

  it("doesn't bring back a donation that was refunded", async () => {
    const { t, ids } = await world();
    const donationId = await pendingDonation(t, ids.fundraiser);
    await t.run((ctx) => ctx.db.patch(donationId, { status: "REFUNDED" }));
    const body = event();

    const response = await post(t, body, await signedHeaders(body));

    expect(response.status).toBe(200);
    expect((await donationRow(t, donationId))?.status).toBe("REFUNDED");
    expect(paystackCalls()).toHaveLength(0);
  });

  it("still records it if the donor's first try had failed", async () => {
    // Paystack's checkout lets a donor try again on the same reference.
    const { t, ids } = await world();
    const donationId = await pendingDonation(t, ids.fundraiser);
    await t.run((ctx) => ctx.db.patch(donationId, { status: "FAILED" }));
    const body = event();

    await post(t, body, await signedHeaders(body));

    expect((await donationRow(t, donationId))?.status).toBe("COMPLETED");
  });
});

describe("a payment Paystack doesn't confirm", () => {
  it("doesn't credit a 'success' notification that Paystack says failed", async () => {
    const { t, ids } = await world();
    const donationId = await pendingDonation(t, ids.fundraiser);
    fetchMock.mockImplementation(async () =>
      json(
        verifyBody({
          status: "failed",
          gateway_response: "Insufficient funds",
        }),
      ),
    );
    const body = event();

    const response = await post(t, body, await signedHeaders(body));

    expect(response.status).toBe(200);
    expect(await donationRow(t, donationId)).toMatchObject({
      status: "FAILED",
      failureReason: "Insufficient funds",
    });
    expect(await figures(t, ids.fundraiser)).toMatchObject({ settledNet: 0 });
  });

  it("leaves it pending while Paystack says the donor hasn't finished", async () => {
    const { t, ids } = await world();
    const donationId = await pendingDonation(t, ids.fundraiser);
    for (const status of ["abandoned", "pending", "ongoing"]) {
      fetchMock.mockImplementation(async () => json(verifyBody({ status })));
      const body = event();
      const response = await post(t, body, await signedHeaders(body));
      expect(response.status).toBe(200);
    }
    expect((await donationRow(t, donationId))?.status).toBe("PENDING");
  });

  it("settles a failure notification the same way, by asking", async () => {
    const { t, ids } = await world();
    const donationId = await pendingDonation(t, ids.fundraiser);
    fetchMock.mockImplementation(async () =>
      json(verifyBody({ status: "failed", gateway_response: "Cancelled" })),
    );
    const body = event("charge.failed");

    await post(t, body, await signedHeaders(body));

    expect((await donationRow(t, donationId))?.status).toBe("FAILED");
  });

  it("doesn't record a payment for a different amount, and tells staff", async () => {
    const { t, ids } = await world();
    const donationId = await pendingDonation(t, ids.fundraiser);
    fetchMock.mockImplementation(async () =>
      json(verifyBody({ amount: 50000 })),
    );
    const body = event();

    const response = await post(t, body, await signedHeaders(body));

    // 200: asking again can't change what was paid.
    expect(response.status).toBe(200);
    expect((await donationRow(t, donationId))?.status).toBe("PENDING");
    expect(await alertKinds(t)).toEqual(["PAYSTACK_WEBHOOK_FAILED"]);
    expect(await figures(t, ids.fundraiser)).toMatchObject({ settledNet: 0 });
  });

  it("doesn't record a payment in another currency", async () => {
    const { t, ids } = await world();
    const donationId = await pendingDonation(t, ids.fundraiser);
    fetchMock.mockImplementation(async () =>
      json(verifyBody({ currency: "USD" })),
    );
    const body = event();

    await post(t, body, await signedHeaders(body));

    expect((await donationRow(t, donationId))?.status).toBe("PENDING");
    expect(await alertKinds(t)).toEqual(["PAYSTACK_WEBHOOK_FAILED"]);
  });

  it("is an error answer, so Paystack tries again, when Paystack can't be reached", async () => {
    const { t, ids } = await world();
    const donationId = await pendingDonation(t, ids.fundraiser);
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    const body = event();

    const response = await post(t, body, await signedHeaders(body)).catch(
      () => null,
    );

    // Either an error response or a thrown error: never a 200.
    expect(response === null || response.status >= 500).toBe(true);
    expect((await donationRow(t, donationId))?.status).toBe("PENDING");
    expect(await alertKinds(t)).toEqual(["PAYSTACK_WEBHOOK_FAILED"]);
  });
});

describe("a payment we have no donation for", () => {
  it("tells staff, since a donor has paid and nothing was recorded", async () => {
    const { t } = await world();
    const body = event("charge.success", "unknown-ref");

    const response = await post(t, body, await signedHeaders(body));

    expect(response.status).toBe(200);
    expect(await alertKinds(t)).toEqual(["PAYSTACK_PAYMENT_UNMATCHED"]);
    expect(paystackCalls()).toHaveLength(0);
  });

  it("says nothing about a failed payment with no donation", async () => {
    const { t } = await world();
    const body = event("charge.failed", "unknown-ref");

    const response = await post(t, body, await signedHeaders(body));

    expect(response.status).toBe(200);
    expect(await alertKinds(t)).toEqual([]);
  });
});

describe("notifications that aren't about a payment", () => {
  it("are acknowledged and left alone", async () => {
    const { t, ids } = await world();
    const donationId = await pendingDonation(t, ids.fundraiser);
    for (const name of [
      "transfer.success",
      "refund.pending",
      "refund.processing",
      "customeridentification.success",
    ]) {
      const body = event(name);
      const response = await post(t, body, await signedHeaders(body));
      expect(response.status).toBe(200);
    }
    expect((await donationRow(t, donationId))?.status).toBe("PENDING");
    expect(paystackCalls()).toHaveLength(0);
    expect(await alertKinds(t)).toEqual([]);
  });

  it("answers 400 to a payment notification with no reference", async () => {
    const { t } = await world();
    const body = event("charge.success", null);

    const response = await post(t, body, await signedHeaders(body));

    expect(response.status).toBe(400);
    expect(await alertKinds(t)).toEqual(["PAYSTACK_WEBHOOK_FAILED"]);
  });

  it("answers 400 to a signed body that isn't a notification", async () => {
    const { t } = await world();
    const body = "[]";

    const response = await post(t, body, await signedHeaders(body));

    expect(response.status).toBe(400);
    expect(await alertKinds(t)).toEqual(["PAYSTACK_WEBHOOK_FAILED"]);
  });
});

// ---- Refunds and disputes -----------------------------------------------

const refundEvent = (name: string, data: Record<string, unknown> = {}) =>
  JSON.stringify({
    event: name,
    data: {
      status: "processed",
      transaction_reference: REFERENCE,
      refund_reference: "RF-77",
      amount: "80000",
      currency: "KES",
      ...data,
    },
  });

const disputeEvent = (name: string, data: Record<string, unknown> = {}) =>
  JSON.stringify({
    event: name,
    data: {
      id: 4411,
      status:
        name === "charge.dispute.resolve"
          ? "resolved"
          : "awaiting-merchant-feedback",
      resolution:
        name === "charge.dispute.resolve" ? "merchant-accepted" : null,
      refund_amount: 80000,
      currency: "KES",
      transaction: { id: 4099260516, reference: REFERENCE, amount: 80000 },
      ...data,
    },
  });

const send = async (t: T, body: string) =>
  post(t, body, await signedHeaders(body));

// A donation Paystack has confirmed and that counts towards the fundraiser.
async function completedDonation(t: T, fundraiserId: Id<"fundraisers">) {
  const donationId = await pendingDonation(t, fundraiserId);
  await send(t, event());
  await settle(t);
  expect((await donationRow(t, donationId))?.status).toBe("COMPLETED");
  return donationId;
}

const openAlerts = (t: T) =>
  t.run(async (ctx) =>
    (await ctx.db.query("systemAlerts").collect()).map((row) => ({
      kind: row.kind,
      reference: row.reference,
      detail: row.detail,
    })),
  );

describe("Paystack refunding a payment", () => {
  it("records a full refund, takes the money off the fundraiser, and says who", async () => {
    const { t, ids } = await world();
    const donationId = await completedDonation(t, ids.fundraiser);
    expect(await figures(t, ids.fundraiser)).toMatchObject({ settledNet: 800 });
    fetchMock.mockClear();

    const response = await send(t, refundEvent("refund.processed"));
    await settle(t);

    expect(response.status).toBe(200);
    expect(await donationRow(t, donationId)).toMatchObject({
      status: "REFUNDED",
      refundSource: "PAYSTACK",
      refundProviderId: "RF-77",
      refundReason: "Paystack refunded this payment.",
    });
    expect(await figures(t, ids.fundraiser)).toEqual({
      settledNet: 0,
      pendingNet: 0,
      reserved: 0,
      paid: 0,
    });
    expect(await openAlerts(t)).toEqual([]);
    // The refund is taken at Paystack's word: nothing is asked of Paystack.
    expect(paystackCalls()).toHaveLength(0);
  });

  it("takes it off the fundraiser's totals too", async () => {
    const { t, ids } = await world();
    await completedDonation(t, ids.fundraiser);
    const before = await t.run((ctx) => ctx.db.get(ids.fundraiser));

    await send(t, refundEvent("refund.processed"));

    const after = await t.run((ctx) => ctx.db.get(ids.fundraiser));
    expect(after?.amountRaised).toBe((before?.amountRaised ?? 0) - 800);
    expect(after?.donorCount).toBe((before?.donorCount ?? 0) - 1);
  });

  it("finds the payment when Paystack nests the reference, and takes a numeric amount", async () => {
    const { t, ids } = await world();
    const donationId = await completedDonation(t, ids.fundraiser);

    await send(
      t,
      refundEvent("refund.processed", {
        transaction_reference: undefined,
        transaction: { reference: REFERENCE },
        amount: 80000,
      }),
    );

    expect((await donationRow(t, donationId))?.status).toBe("REFUNDED");
  });

  it("does nothing the second time Paystack says it", async () => {
    const { t, ids } = await world();
    const donationId = await completedDonation(t, ids.fundraiser);
    await send(t, refundEvent("refund.processed"));
    const first = await donationRow(t, donationId);
    vi.setSystemTime(new Date(NOW.getTime() + 3600_000));

    const again = await send(t, refundEvent("refund.processed"));

    expect(again.status).toBe(200);
    expect(await donationRow(t, donationId)).toEqual(first);
    expect(await figures(t, ids.fundraiser)).toMatchObject({ settledNet: 0 });
    expect(await openAlerts(t)).toEqual([]);
  });

  it("is quietly fine when staff had already recorded the refund", async () => {
    const { t, ids } = await world();
    const donationId = await completedDonation(t, ids.fundraiser);
    await t.run((ctx) =>
      ctx.db.patch(donationId, { status: "REFUNDED", refundSource: "STAFF" }),
    );

    const response = await send(t, refundEvent("refund.processed"));

    expect(response.status).toBe(200);
    expect((await donationRow(t, donationId))?.refundSource).toBe("STAFF");
    expect(await openAlerts(t)).toEqual([]);
  });

  it("doesn't record a part-refund, and tells staff", async () => {
    const { t, ids } = await world();
    const donationId = await completedDonation(t, ids.fundraiser);

    const response = await send(
      t,
      refundEvent("refund.processed", { amount: "30000" }),
    );

    expect(response.status).toBe(200);
    expect((await donationRow(t, donationId))?.status).toBe("COMPLETED");
    expect(await figures(t, ids.fundraiser)).toMatchObject({ settledNet: 800 });
    const alerts = await openAlerts(t);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      kind: "PAYSTACK_REFUND_CHECK",
      reference: REFERENCE,
    });
    expect(alerts[0].detail).toContain("refund.processed");
  });

  it("doesn't record a refund that doesn't say how much, and tells staff", async () => {
    const { t, ids } = await world();
    const donationId = await completedDonation(t, ids.fundraiser);

    await send(t, refundEvent("refund.processed", { amount: undefined }));

    expect((await donationRow(t, donationId))?.status).toBe("COMPLETED");
    expect(await alertKinds(t)).toEqual(["PAYSTACK_REFUND_CHECK"]);
  });

  it("doesn't record a refund in another currency", async () => {
    const { t, ids } = await world();
    const donationId = await completedDonation(t, ids.fundraiser);

    await send(t, refundEvent("refund.processed", { currency: "USD" }));

    expect((await donationRow(t, donationId))?.status).toBe("COMPLETED");
    expect(await alertKinds(t)).toEqual(["PAYSTACK_REFUND_CHECK"]);
  });

  it("tells staff about a refund for a payment that isn't ours, and answers 200", async () => {
    const { t } = await world();

    const response = await send(
      t,
      refundEvent("refund.processed", {
        transaction_reference: "someone-else",
      }),
    );

    expect(response.status).toBe(200);
    const alerts = await openAlerts(t);
    expect(alerts).toEqual([
      {
        kind: "PAYSTACK_REFUND_CHECK",
        reference: "someone-else",
        detail: expect.stringContaining("No donation has this reference"),
      },
    ]);
  });

  it("tells staff about a refund that names no payment at all", async () => {
    const { t } = await world();

    const response = await send(
      t,
      refundEvent("refund.processed", { transaction_reference: undefined }),
    );

    expect(response.status).toBe(200);
    const [alert] = await openAlerts(t);
    expect(alert.kind).toBe("PAYSTACK_REFUND_CHECK");
    expect(alert.reference).toBe("RF-77");
  });

  it("tells staff when the donation never completed, and leaves it alone", async () => {
    const { t, ids } = await world();
    const donationId = await pendingDonation(t, ids.fundraiser);

    const response = await send(t, refundEvent("refund.processed"));

    expect(response.status).toBe(200);
    expect((await donationRow(t, donationId))?.status).toBe("PENDING");
    const [alert] = await openAlerts(t);
    expect(alert.kind).toBe("PAYSTACK_REFUND_CHECK");
    expect(alert.detail).toContain("never completed");
  });

  it("only believes a signed notification", async () => {
    const { t, ids } = await world();
    const donationId = await completedDonation(t, ids.fundraiser);
    const body = refundEvent("refund.processed");

    const response = await post(
      t,
      body,
      await signedHeaders(body, "whsec_wrong"),
    );

    expect(response.status).toBe(401);
    expect((await donationRow(t, donationId))?.status).toBe("COMPLETED");
  });

  it("says nothing about a refund that is still on its way", async () => {
    const { t, ids } = await world();
    const donationId = await completedDonation(t, ids.fundraiser);

    for (const name of ["refund.pending", "refund.processing"]) {
      const response = await send(
        t,
        refundEvent(name, { status: name.slice(7) }),
      );
      expect(response.status).toBe(200);
    }

    expect((await donationRow(t, donationId))?.status).toBe("COMPLETED");
    expect(await openAlerts(t)).toEqual([]);
  });

  it.each([
    ["refund.failed", "hasn't been paid back"],
    ["refund.needs-attention", "needs something from you"],
  ])(
    "tells staff when a refund is %s, and leaves the donation as it was",
    async (name, words) => {
      const { t, ids } = await world();
      const donationId = await completedDonation(t, ids.fundraiser);

      const response = await send(
        t,
        refundEvent(name, { status: name.slice(7) }),
      );

      expect(response.status).toBe(200);
      expect((await donationRow(t, donationId))?.status).toBe("COMPLETED");
      expect(await figures(t, ids.fundraiser)).toMatchObject({
        settledNet: 800,
      });
      const alerts = await openAlerts(t);
      expect(alerts).toHaveLength(1);
      expect(alerts[0]).toMatchObject({
        kind: "PAYSTACK_REFUND_CHECK",
        reference: REFERENCE,
      });
      expect(alerts[0].detail).toContain(words);
    },
  );

  it("answers with an error, and an alert, when recording it fails, so Paystack tries again", async () => {
    const { t, ids } = await world();
    await completedDonation(t, ids.fundraiser);
    // Two donations with one reference can't be told apart, so recording
    // fails (as it would for any other fault in our own data).
    await pendingDonation(t, ids.fundraiser);

    const response = await send(t, refundEvent("refund.processed")).catch(
      () => null,
    );

    // Either an error response or a thrown error: never a 200.
    expect(response === null || response.status >= 500).toBe(true);
    expect(await alertKinds(t)).toEqual(["PAYSTACK_WEBHOOK_FAILED"]);
  });
});

describe("a donor disputing a payment with their bank", () => {
  it("tells staff at once, as an error, and doesn't touch the donation", async () => {
    const { t, ids } = await world();
    const donationId = await completedDonation(t, ids.fundraiser);

    const response = await send(t, disputeEvent("charge.dispute.create"));

    expect(response.status).toBe(200);
    expect((await donationRow(t, donationId))?.status).toBe("COMPLETED");
    expect(await figures(t, ids.fundraiser)).toMatchObject({ settledNet: 800 });
    const alerts = await openAlerts(t);
    expect(alerts).toEqual([
      {
        kind: "PAYSTACK_DISPUTE",
        reference: REFERENCE,
        detail: expect.stringContaining(REFERENCE),
      },
    ]);
  });

  it("counts Paystack's reminders on the same alert instead of adding more", async () => {
    const { t, ids } = await world();
    await completedDonation(t, ids.fundraiser);
    await send(t, disputeEvent("charge.dispute.create"));

    // The alert system ignores repeats that come in a burst.
    vi.setSystemTime(new Date(NOW.getTime() + 4 * 3600_000));
    await send(t, disputeEvent("charge.dispute.remind"));

    const rows = await t.run((ctx) => ctx.db.query("systemAlerts").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0].count).toBe(2);
  });

  it("is still told about a dispute on a payment we can't find", async () => {
    const { t } = await world();

    const response = await send(t, disputeEvent("charge.dispute.create"));

    expect(response.status).toBe(200);
    expect(await alertKinds(t)).toEqual(["PAYSTACK_DISPUTE"]);
  });

  it("takes the donation off the fundraiser when the dispute is lost", async () => {
    const { t, ids } = await world();
    const donationId = await completedDonation(t, ids.fundraiser);

    const response = await send(t, disputeEvent("charge.dispute.resolve"));
    await settle(t);

    expect(response.status).toBe(200);
    expect(await donationRow(t, donationId)).toMatchObject({
      status: "REFUNDED",
      refundSource: "PAYSTACK",
      refundProviderId: "4411",
      refundReason: "Paystack reversed this payment (a dispute or chargeback).",
    });
    expect(await figures(t, ids.fundraiser)).toMatchObject({ settledNet: 0 });
    expect(await openAlerts(t)).toEqual([]);
  });

  it("does the same when Paystack accepted it for us", async () => {
    const { t, ids } = await world();
    const donationId = await completedDonation(t, ids.fundraiser);

    await send(
      t,
      disputeEvent("charge.dispute.resolve", { resolution: "auto-accepted" }),
    );

    expect((await donationRow(t, donationId))?.status).toBe("REFUNDED");
  });

  it("leaves the donation alone when the dispute is declined", async () => {
    const { t, ids } = await world();
    const donationId = await completedDonation(t, ids.fundraiser);

    const response = await send(
      t,
      disputeEvent("charge.dispute.resolve", { resolution: "declined" }),
    );

    expect(response.status).toBe(200);
    expect((await donationRow(t, donationId))?.status).toBe("COMPLETED");
    expect(await figures(t, ids.fundraiser)).toMatchObject({ settledNet: 800 });
    expect(await openAlerts(t)).toEqual([]);
  });

  it("tells staff when it ended in a way we can't read, and leaves the donation alone", async () => {
    const { t, ids } = await world();
    const donationId = await completedDonation(t, ids.fundraiser);

    await send(
      t,
      disputeEvent("charge.dispute.resolve", { resolution: "something-new" }),
    );

    expect((await donationRow(t, donationId))?.status).toBe("COMPLETED");
    expect(await alertKinds(t)).toEqual(["PAYSTACK_REFUND_CHECK"]);
  });

  it("tells staff when less than the whole payment went back", async () => {
    const { t, ids } = await world();
    const donationId = await completedDonation(t, ids.fundraiser);

    await send(
      t,
      disputeEvent("charge.dispute.resolve", { refund_amount: 20000 }),
    );

    expect((await donationRow(t, donationId))?.status).toBe("COMPLETED");
    expect(await alertKinds(t)).toEqual(["PAYSTACK_REFUND_CHECK"]);
  });
});

describe("a notification that isn't from Paystack", () => {
  it("is turned away with a warning, and nothing is recorded or asked", async () => {
    const { t, ids } = await world();
    const donationId = await pendingDonation(t, ids.fundraiser);
    const body = event();

    const response = await post(
      t,
      body,
      await signedHeaders(body, "whsec_a_strangers_guess"),
    );

    expect(response.status).toBe(401);
    expect((await donationRow(t, donationId))?.status).toBe("PENDING");
    expect(paystackCalls()).toHaveLength(0);
    expect(await alertKinds(t)).toEqual(["PAYSTACK_WEBHOOK_REJECTED"]);
  });

  it("is turned away when it has no signature at all", async () => {
    const { t } = await world();

    const response = await post(t, event(), {
      "Content-Type": "application/json",
    });

    expect(response.status).toBe(401);
    expect(await alertKinds(t)).toEqual(["PAYSTACK_WEBHOOK_REJECTED"]);
  });

  it("is turned away when the signature is old", async () => {
    const { t } = await world();
    const body = event();
    const old = Math.floor(Date.now() / 1000) - 3600;

    const response = await post(
      t,
      body,
      await signedHeaders(body, SIGNING_SECRET, old),
    );

    expect(response.status).toBe(401);
    expect(await alertKinds(t)).toEqual(["PAYSTACK_WEBHOOK_REJECTED"]);
  });

  it("is turned away when the body was changed after signing", async () => {
    const { t, ids } = await world();
    const donationId = await pendingDonation(t, ids.fundraiser);
    const headers = await signedHeaders(event());

    const response = await post(
      t,
      event("charge.success", REFERENCE + "x"),
      headers,
    );

    expect(response.status).toBe(401);
    expect((await donationRow(t, donationId))?.status).toBe("PENDING");
  });

  it("can't get around the newer check by sending the older header", async () => {
    const { t } = await world();
    const body = event();
    const legacy = await hmacSha512Hex(SECRET_KEY, body);

    const response = await post(t, body, { "X-Paystack-Signature": legacy });

    expect(response.status).toBe(401);
  });
});

describe("before a signing secret is set", () => {
  it("accepts the older header, signed with the secret key", async () => {
    const { t, ids } = await world();
    vi.stubEnv("PAYSTACK_WEBHOOK_SIGNING_SECRET", "");
    const donationId = await pendingDonation(t, ids.fundraiser);
    const body = event();

    const response = await post(t, body, {
      "X-Paystack-Signature": await hmacSha512Hex(SECRET_KEY, body),
    });

    expect(response.status).toBe(200);
    expect((await donationRow(t, donationId))?.status).toBe("COMPLETED");
  });
});

describe("when Paystack isn't set up here", () => {
  it("raises an error alert and turns everything away", async () => {
    const { t, ids } = await world();
    vi.stubEnv("PAYSTACK_SECRET_KEY", "");
    vi.stubEnv("PAYSTACK_WEBHOOK_SIGNING_SECRET", "");
    const donationId = await pendingDonation(t, ids.fundraiser);
    const body = event();

    const response = await post(t, body, await signedHeaders(body));

    expect(response.status).toBe(401);
    expect((await donationRow(t, donationId))?.status).toBe("PENDING");
    expect(await alertKinds(t)).toEqual(["PAYSTACK_NOT_CONFIGURED"]);
  });

  it("raises the same alert when only the signing secret is set, so it can't ask Paystack", async () => {
    const { t, ids } = await world();
    vi.stubEnv("PAYSTACK_SECRET_KEY", "");
    const donationId = await pendingDonation(t, ids.fundraiser);
    const body = event();

    const response = await post(t, body, await signedHeaders(body)).catch(
      () => null,
    );

    expect(response === null || response.status >= 500).toBe(true);
    expect((await donationRow(t, donationId))?.status).toBe("PENDING");
    expect(await alertKinds(t)).toContain("PAYSTACK_NOT_CONFIGURED");
  });
});
