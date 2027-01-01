/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { PLATFORM_FEE_RATE } from "@gouplift/shared/constants/platform-fee";
import { DONATIONS_CLOSED_MESSAGE } from "./lib/donationGate";
import { CHECK_EVERY_MS, paymentsToCheck } from "./paystack";
import { figures, seedPayoutWorld, type T } from "./payouts.fixtures";

// The real auth component needs a running Better Auth deployment. These tests
// only need `safeGetAuthUser`, so it reads the identity convex-test attaches.
vi.mock("./auth", () => ({
  authComponent: {
    safeGetAuthUser: async (ctx: {
      auth: { getUserIdentity: () => Promise<{ subject: string } | null> };
    }) => {
      const identity = await ctx.auth.getUserIdentity();
      return identity
        ? {
            _id: identity.subject,
            emailVerified: true,
            phoneNumberVerified: true,
          }
        : null;
    },
    registerRoutes: () => {},
  },
  createAuth: () => ({}),
}));

const modules = import.meta.glob("./**/*.ts");

const SECRET_KEY = "sk_test_checkout_key";
const ORIGIN = "https://gouplift.example.test";
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
// Falls on a run that also looks at the older payments (see paymentsToCheck).
const NOW =
  Math.ceil(Date.parse("2026-12-25T12:00:00Z") / (36 * CHECK_EVERY_MS)) *
  (36 * CHECK_EVERY_MS);

const fetchMock = vi.fn();

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const initializeAnswer = (reference: string) =>
  json({
    status: true,
    message: "Authorization URL created",
    data: {
      authorization_url: "https://checkout.paystack.com/abc123",
      access_code: "abc123",
      reference,
    },
  });

const verifyAnswer = (reference: string, data: Record<string, unknown> = {}) =>
  json({
    status: true,
    message: "Verification successful",
    data: {
      id: 4099260516,
      reference,
      status: "success",
      amount: 80000,
      currency: "KES",
      channel: "mobile_money",
      fees: 1200,
      paid_at: "2026-12-25T11:59:30.000Z",
      gateway_response: "Successful",
      authorization: { bank: "M-PESA" },
      ...data,
    },
  });

/** What the stand-in for Paystack answers, by address. Tests replace these. */
let onInitialize: (body: Record<string, unknown>) => Promise<Response>;
let onVerify: (reference: string) => Promise<Response>;

const paystackCalls = (path: string) =>
  fetchMock.mock.calls.filter(([url]) =>
    String(url).startsWith(`https://api.paystack.co${path}`),
  );
const initializeBodies = () =>
  paystackCalls("/transaction/initialize").map(([, init]) =>
    JSON.parse(init.body as string),
  );
const verifiedReferences = () =>
  paystackCalls("/transaction/verify/").map(([url]) =>
    decodeURIComponent(String(url).split("/").pop() ?? ""),
  );

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.stubEnv("PAYSTACK_SECRET_KEY", SECRET_KEY);
  vi.stubEnv("ALLOWED_APP_ORIGINS", ORIGIN);
  onInitialize = async (body) => initializeAnswer(String(body.reference));
  onVerify = async (reference) => verifyAnswer(reference);
  fetchMock.mockReset();
  fetchMock.mockImplementation(
    async (url: string, init?: { body?: string }) => {
      const address = String(url);
      if (address === "https://api.paystack.co/transaction/initialize") {
        return onInitialize(JSON.parse(init?.body ?? "{}"));
      }
      if (address.startsWith("https://api.paystack.co/transaction/verify/")) {
        return onVerify(decodeURIComponent(address.split("/").pop() ?? ""));
      }
      return json({});
    },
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

const world = () => seedPayoutWorld(convexTest(schema, modules));
const settle = (t: T) => t.finishAllScheduledFunctions(vi.runAllTimers);

const donate = (
  t: T,
  fundraiserId: Id<"fundraisers">,
  overrides: Record<string, unknown> = {},
) =>
  t.action(api.paystack.startPaystackCheckout, {
    fundraiserId,
    grossAmount: 800,
    isAnonymous: false,
    donorName: "Wanjiru",
    donorEmail: "donor@example.test",
    donorPhone: "+254712345678",
    origin: ORIGIN,
    acceptedLegal: true,
    ...overrides,
  });

const donationRows = (t: T) =>
  t.run((ctx) => ctx.db.query("donations").collect());
const alertKinds = (t: T) =>
  t.run(async (ctx) =>
    (await ctx.db.query("systemAlerts").collect()).map((row) => row.kind),
  );
const rateLimitRows = (t: T) =>
  t.run((ctx) => ctx.db.query("rateLimits").collect());

// ---- Starting a payment ---------------------------------------------------

describe("starting a Paystack payment", () => {
  it("sets up the payment in shillings and sends the donor to Paystack's page", async () => {
    const { t, ids } = await world();

    const result = await donate(t, ids.fundraiser);

    expect(result.checkoutUrl).toBe("https://checkout.paystack.com/abc123");
    const [body] = initializeBodies();
    const [, init] = paystackCalls("/transaction/initialize")[0];
    expect(init.headers.Authorization).toBe(`Bearer ${SECRET_KEY}`);
    expect(body).toMatchObject({
      email: "donor@example.test",
      amount: 80000,
      currency: "KES",
      channels: ["mobile_money", "card"],
      callback_url: `${ORIGIN}/fundraiser/${ids.fundraiser}?donation=${result.donationId}`,
    });
    expect(body.metadata.cancel_action).toBe(body.callback_url);
    expect(body.reference).toMatch(/^gu-[0-9a-f-]{36}$/);
  });

  it("keeps the donor's name, phone number and message out of what Paystack is sent", async () => {
    const { t, ids } = await world();

    await donate(t, ids.fundraiser, { message: "In memory of Baba" });

    const sent = JSON.stringify(initializeBodies()[0]);
    expect(sent).not.toContain("Wanjiru");
    expect(sent).not.toContain("254712345678");
    expect(sent).not.toContain("Baba");
    // Only the ids, so staff can find the donation from the Paystack dashboard.
    expect(initializeBodies()[0].metadata.custom_fields).toEqual([
      {
        display_name: "GoUplift fundraiser",
        variable_name: "fundraiser_id",
        value: ids.fundraiser,
      },
      {
        display_name: "GoUplift donation",
        variable_name: "donation_id",
        value: expect.any(String),
      },
    ]);
  });

  it("records a waiting donation, with the reference Paystack was given", async () => {
    const { t, ids } = await world();

    const { donationId } = await donate(t, ids.fundraiser, {
      message: "Pole sana",
      isAnonymous: true,
    });

    const [row] = await donationRows(t);
    expect(row).toMatchObject({
      _id: donationId,
      fundraiserId: ids.fundraiser,
      status: "PENDING",
      payoutStatus: "NOT_YET_PAYABLE",
      provider: "PAYSTACK",
      paystackReference: initializeBodies()[0].reference,
      grossAmount: 800,
      currency: "KES",
      donorEmail: "donor@example.test",
      donorName: "Wanjiru",
      donorPhone: "+254712345678",
      message: "Pole sana",
      isAnonymous: true,
      platformFeeRate: PLATFORM_FEE_RATE,
    });
    expect(row.platformFeeAmount + row.netAmount).toBeCloseTo(800, 2);
    // Nothing counts until Paystack says it was paid.
    expect(await figures(t, ids.fundraiser)).toMatchObject({ settledNet: 0 });
  });

  it("has the donation ready to be found before Paystack is asked", async () => {
    // A notification can't arrive before Paystack has the payment, but it can
    // arrive before our call to Paystack has returned.
    const { t, ids } = await world();
    let foundMidCall: unknown = "Paystack was never called";
    onInitialize = async (body) => {
      foundMidCall = await t.query(
        internal.paystackWebhook.getDonationByReference,
        { reference: String(body.reference) },
      );
      return initializeAnswer(String(body.reference));
    };

    await donate(t, ids.fundraiser);

    expect(foundMidCall).toMatchObject({ status: "PENDING", grossAmount: 800 });
  });

  it("charges exactly the whole cents it records", async () => {
    const { t, ids } = await world();

    await donate(t, ids.fundraiser, { grossAmount: 250.456 });

    expect(initializeBodies()[0].amount).toBe(25046);
    expect((await donationRows(t))[0].grossAmount).toBe(250.46);
  });

  it("links the donation to the signed-in donor, and to no one for a guest", async () => {
    const { t, ids } = await world();

    await donate(t, ids.fundraiser);
    await t
      .withIdentity({ subject: "auth_stranger" })
      .action(api.paystack.startPaystackCheckout, {
        fundraiserId: ids.fundraiser,
        grossAmount: 500,
        isAnonymous: false,
        donorEmail: "other@example.test",
        origin: ORIGIN,
        acceptedLegal: true,
      });

    const rows = await donationRows(t);
    expect(rows.find((row) => row.grossAmount === 800)?.donorUserId).toBe(
      undefined,
    );
    expect(rows.find((row) => row.grossAmount === 500)?.donorUserId).toBe(
      ids.stranger,
    );
  });

  it("returns the donor to the first allowed address if the page named another", async () => {
    const { t, ids } = await world();

    await donate(t, ids.fundraiser, { origin: "https://evil.example.test" });

    expect(initializeBodies()[0].callback_url.startsWith(`${ORIGIN}/`)).toBe(
      true,
    );
  });

  it("gives each attempt its own reference", async () => {
    const { t, ids } = await world();

    await donate(t, ids.fundraiser);
    await donate(t, ids.fundraiser);

    const [first, second] = initializeBodies();
    expect(first.reference).not.toBe(second.reference);
  });
});

describe("a payment that can't be started", () => {
  it("refuses an amount that isn't more than nothing, without creating anything", async () => {
    const { t, ids } = await world();

    for (const grossAmount of [0, -50, Number.NaN, 0.001]) {
      await expect(donate(t, ids.fundraiser, { grossAmount })).rejects.toThrow(
        "Donation amount must be greater than 0.",
      );
    }

    expect(await donationRows(t)).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a missing email", async () => {
    const { t, ids } = await world();

    await expect(
      donate(t, ids.fundraiser, { donorEmail: "   " }),
    ).rejects.toThrow("Email is required.");

    expect(await donationRows(t)).toHaveLength(0);
  });

  describe("a test key and the live site", () => {
    const LIVE = "https://www.gouplift.africa";

    it("refuses a test key on the live site, tells staff, and creates nothing", async () => {
      const { t, ids } = await world();
      vi.stubEnv("ALLOWED_APP_ORIGINS", LIVE);

      await expect(donate(t, ids.fundraiser, { origin: LIVE })).rejects.toThrow(
        "Paying with M-Pesa or card isn't available right now.",
      );

      expect(await alertKinds(t)).toEqual(["PAYSTACK_TEST_KEY_ON_LIVE_SITE"]);
      expect(await donationRows(t)).toHaveLength(0);
      expect(await rateLimitRows(t)).toHaveLength(0);
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("also on the live site's address without www", async () => {
      const { t, ids } = await world();
      vi.stubEnv("ALLOWED_APP_ORIGINS", "https://gouplift.africa");

      await expect(
        donate(t, ids.fundraiser, { origin: "https://gouplift.africa" }),
      ).rejects.toThrow("isn't available right now");

      expect(await alertKinds(t)).toEqual(["PAYSTACK_TEST_KEY_ON_LIVE_SITE"]);
    });

    it("can't be got round by asking to return to another address", async () => {
      const { t, ids } = await world();
      // The live deployment only allows the live site, so any other address
      // asked for becomes the live site.
      vi.stubEnv("ALLOWED_APP_ORIGINS", LIVE);

      await expect(
        donate(t, ids.fundraiser, { origin: "http://localhost:3000" }),
      ).rejects.toThrow("isn't available right now");

      expect(fetchMock).not.toHaveBeenCalled();
    });

    it("takes a live key on the live site", async () => {
      const { t, ids } = await world();
      vi.stubEnv("ALLOWED_APP_ORIGINS", LIVE);
      vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_live_checkout_key");

      const result = await donate(t, ids.fundraiser, { origin: LIVE });

      expect(result.checkoutUrl).toBe("https://checkout.paystack.com/abc123");
      expect(await alertKinds(t)).toEqual([]);
    });

    it("carries on taking a test key away from the live site", async () => {
      const { t, ids } = await world();
      vi.stubEnv(
        "ALLOWED_APP_ORIGINS",
        "http://localhost:3000,https://preview.example.test",
      );

      for (const origin of [
        "http://localhost:3000",
        "https://preview.example.test",
      ]) {
        const result = await donate(t, ids.fundraiser, {
          origin,
          donorEmail: `${origin.length}@example.test`,
        });
        expect(result.checkoutUrl).toBe("https://checkout.paystack.com/abc123");
      }
      expect(await alertKinds(t)).toEqual([]);
    });
  });

  it("tells staff, and not the donor why, when Paystack isn't set up", async () => {
    const { t, ids } = await world();
    vi.stubEnv("PAYSTACK_SECRET_KEY", "");

    await expect(donate(t, ids.fundraiser)).rejects.toThrow(
      "Paying with M-Pesa or card isn't available right now.",
    );

    expect(await alertKinds(t)).toEqual(["PAYSTACK_NOT_CONFIGURED"]);
    // No leftover waiting donation, and no use of the donor's allowance.
    expect(await donationRows(t)).toHaveLength(0);
    expect(await rateLimitRows(t)).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("tells the donor a fundraiser is closed, and creates nothing", async () => {
    const { t, ids } = await world();
    await t.run((ctx) => ctx.db.patch(ids.fundraiser, { status: "PAUSED" }));

    await expect(donate(t, ids.fundraiser)).rejects.toThrow(
      DONATIONS_CLOSED_MESSAGE,
    );

    expect(await donationRows(t)).toHaveLength(0);
    expect(await rateLimitRows(t)).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("marks the donation failed when Paystack refuses, with Paystack's reason", async () => {
    const { t, ids } = await world();
    onInitialize = async () =>
      json({ status: false, message: "Invalid Amount Sent" }, 400);

    await expect(donate(t, ids.fundraiser)).rejects.toThrow(
      "Could not start checkout. Please try again.",
    );

    const [row] = await donationRows(t);
    expect(row.status).toBe("FAILED");
    expect(row.failureReason).toContain("Invalid Amount Sent");
    // What is kept for staff names neither the key nor the donor.
    expect(row.failureReason).not.toContain(SECRET_KEY);
    expect(row.failureReason).not.toContain("donor@example.test");
    // A failed start doesn't use up the donor's allowance.
    expect(await rateLimitRows(t)).toHaveLength(0);
  });

  it("marks it failed when Paystack can't be reached", async () => {
    const { t, ids } = await world();
    onInitialize = async () => {
      throw new TypeError("fetch failed");
    };

    await expect(donate(t, ids.fundraiser)).rejects.toThrow(
      "Could not start checkout. Please try again.",
    );

    const [row] = await donationRows(t);
    expect(row.status).toBe("FAILED");
    expect(row.failureReason).toContain("Couldn't reach Paystack");
  });

  it("won't send a donor to an address that isn't secure", async () => {
    const { t, ids } = await world();
    onInitialize = async (body) =>
      json({
        status: true,
        message: "ok",
        data: {
          authorization_url: "http://checkout.example.test/pay",
          access_code: "abc",
          reference: body.reference,
        },
      });

    await expect(donate(t, ids.fundraiser)).rejects.toThrow(
      "Could not start checkout.",
    );

    expect((await donationRows(t))[0].status).toBe("FAILED");
  });

  it("won't trust an answer about a different payment", async () => {
    const { t, ids } = await world();
    onInitialize = async () => initializeAnswer("someone-elses-reference");

    await expect(donate(t, ids.fundraiser)).rejects.toThrow(
      "Could not start checkout.",
    );

    expect((await donationRows(t))[0].status).toBe("FAILED");
  });

  it("shares the hourly allowance with the other ways of paying, and counts only payments that started", async () => {
    const { t, ids } = await world();

    onInitialize = async () => json({ status: false, message: "no" }, 400);
    await expect(donate(t, ids.fundraiser)).rejects.toThrow();
    onInitialize = async (body) => initializeAnswer(String(body.reference));

    for (let attempt = 0; attempt < 8; attempt += 1) {
      await donate(t, ids.fundraiser);
    }
    await expect(donate(t, ids.fundraiser)).rejects.toThrow(
      "Too many donation attempts.",
    );

    const [limit] = await rateLimitRows(t);
    expect(limit.key).toBe("donate:email:donor@example.test");
    expect(limit.count).toBe(8);
  });
});

// ---- Asking Paystack when the donor comes back ------------------------------

async function waitingDonation(
  t: T,
  fundraiserId: Id<"fundraisers">,
  options: {
    reference?: string;
    ageMs?: number;
    provider?: "PAYSTACK" | "SASAPAY" | undefined;
    status?: "PENDING" | "COMPLETED" | "FAILED";
  } = {},
) {
  const provider = "provider" in options ? options.provider : "PAYSTACK";
  const reference = options.reference ?? `gu-${Math.random()}`;
  const createdAt = Date.now() - (options.ageMs ?? 10 * MINUTE);
  const donationId = await t.run((ctx) =>
    ctx.db.insert("donations", {
      fundraiserId,
      isAnonymous: false,
      grossAmount: 800,
      currency: "KES",
      ...(provider === "PAYSTACK"
        ? { provider, paystackReference: reference }
        : {}),
      platformFeeRate: 0,
      platformFeeAmount: 0,
      netAmount: 800,
      status: options.status ?? "PENDING",
      payoutStatus: "NOT_YET_PAYABLE",
      createdAt,
      updatedAt: createdAt,
    }),
  );
  return { donationId, reference };
}

const confirm = (t: T, donationId: Id<"donations">) =>
  t.action(api.paystack.confirmPaystackDonation, { donationId });

describe("a donor coming back from Paystack", () => {
  it("records a payment Paystack says was made, even if its notification hasn't come", async () => {
    const { t, ids } = await world();
    const { donationId, reference } = await waitingDonation(t, ids.fundraiser);

    const result = await confirm(t, donationId);
    await settle(t);

    expect(result).toEqual({ status: "COMPLETED" });
    const donation = await t.run((ctx) => ctx.db.get(donationId));
    expect(donation).toMatchObject({
      status: "COMPLETED",
      providerTransactionCode: reference,
      paystackTransactionId: "4099260516",
      gatewayFeeAmount: 12,
      paymentMethod: "MPESA",
    });
    expect(JSON.parse(donation?.providerPayload ?? "{}").event).toBe("verify");
    expect((await figures(t, ids.fundraiser)).settledNet).toBe(800);
  });

  it("leaves it waiting when the donor hasn't paid", async () => {
    const { t, ids } = await world();
    const { donationId } = await waitingDonation(t, ids.fundraiser);
    onVerify = async (reference) =>
      verifyAnswer(reference, { status: "abandoned" });

    expect(await confirm(t, donationId)).toEqual({ status: "PENDING" });
  });

  it("shows a payment Paystack says failed as failed, and a later payment on the same checkout as paid", async () => {
    const { t, ids } = await world();
    const { donationId } = await waitingDonation(t, ids.fundraiser);
    onVerify = async (reference) =>
      verifyAnswer(reference, {
        status: "failed",
        gateway_response: "Insufficient funds",
      });
    expect(await confirm(t, donationId)).toEqual({ status: "FAILED" });

    onVerify = async (reference) => verifyAnswer(reference);
    expect(await confirm(t, donationId)).toEqual({ status: "COMPLETED" });
  });

  it("doesn't ask Paystack about a donation that is already finished", async () => {
    const { t, ids } = await world();
    const { donationId } = await waitingDonation(t, ids.fundraiser, {
      status: "COMPLETED",
    });

    expect(await confirm(t, donationId)).toEqual({ status: "COMPLETED" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says nothing about a donation that isn't a Paystack one, or doesn't exist", async () => {
    const { t, ids } = await world();
    const { donationId: sasapay } = await waitingDonation(t, ids.fundraiser, {
      provider: undefined,
    });
    const { donationId: gone } = await waitingDonation(t, ids.fundraiser);
    await t.run((ctx) => ctx.db.delete(gone));

    expect(await confirm(t, sasapay)).toBeNull();
    expect(await confirm(t, gone)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("answers with what it knows when Paystack can't be reached", async () => {
    const { t, ids } = await world();
    const { donationId } = await waitingDonation(t, ids.fundraiser);
    onVerify = async () => {
      throw new TypeError("fetch failed");
    };

    expect(await confirm(t, donationId)).toEqual({ status: "PENDING" });
  });

  it("tells staff, not the donor, when Paystack isn't set up", async () => {
    const { t, ids } = await world();
    const { donationId } = await waitingDonation(t, ids.fundraiser);
    vi.stubEnv("PAYSTACK_SECRET_KEY", "");

    expect(await confirm(t, donationId)).toEqual({ status: "PENDING" });
    expect(await alertKinds(t)).toEqual(["PAYSTACK_NOT_CONFIGURED"]);
  });

  it("asks Paystack about one donation only so often", async () => {
    const { t, ids } = await world();
    const { donationId } = await waitingDonation(t, ids.fundraiser);
    onVerify = async (reference) =>
      verifyAnswer(reference, { status: "abandoned" });

    for (let ask = 0; ask < 15; ask += 1) {
      expect(await confirm(t, donationId)).toEqual({ status: "PENDING" });
    }

    expect(paystackCalls("/transaction/verify/")).toHaveLength(10);

    // And again once the window has passed.
    vi.setSystemTime(Date.now() + 11 * MINUTE);
    await confirm(t, donationId);
    expect(paystackCalls("/transaction/verify/")).toHaveLength(11);
  });
});

// ---- The check that runs every few minutes ----------------------------------

describe("which waiting payments are asked about", () => {
  it("always includes payments from three minutes to two hours old", () => {
    for (const nowMs of [NOW, NOW + CHECK_EVERY_MS, NOW + 7 * CHECK_EVERY_MS]) {
      expect(paymentsToCheck(nowMs)[0]).toEqual({
        minAgeMs: 3 * MINUTE,
        maxAgeMs: 2 * HOUR,
      });
    }
  });

  it("adds payments up to three days old only every six hours, with no gap", () => {
    expect(paymentsToCheck(NOW)).toEqual([
      { minAgeMs: 3 * MINUTE, maxAgeMs: 2 * HOUR },
      { minAgeMs: 2 * HOUR, maxAgeMs: 72 * HOUR },
    ]);
    const quiet = [1, 2, 18, 35].map((runs) =>
      paymentsToCheck(NOW + runs * CHECK_EVERY_MS),
    );
    for (const windows of quiet) expect(windows).toHaveLength(1);
    expect(paymentsToCheck(NOW + 36 * CHECK_EVERY_MS)).toHaveLength(2);
  });
});

describe("the check on waiting Paystack payments", () => {
  const run = (t: T) =>
    t.action(internal.guardedJobs.checkPaystackPayments, {});

  it("records the ones Paystack says were paid", async () => {
    const { t, ids } = await world();
    const { donationId } = await waitingDonation(t, ids.fundraiser, {
      ageMs: 20 * MINUTE,
    });

    await run(t);
    await settle(t);

    expect((await t.run((ctx) => ctx.db.get(donationId)))?.status).toBe(
      "COMPLETED",
    );
    expect((await figures(t, ids.fundraiser)).settledNet).toBe(800);
  });

  it("leaves alone payments that are too fresh, finished, or not Paystack's", async () => {
    const { t, ids } = await world();
    await waitingDonation(t, ids.fundraiser, { ageMs: MINUTE });
    await waitingDonation(t, ids.fundraiser, {
      ageMs: 20 * MINUTE,
      status: "COMPLETED",
    });
    await waitingDonation(t, ids.fundraiser, {
      ageMs: 20 * MINUTE,
      provider: undefined,
    });
    await waitingDonation(t, ids.fundraiser, {
      ageMs: 20 * MINUTE,
      status: "FAILED",
    });

    await run(t);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("looks at older payments on the six-hourly run, and never at ones past three days", async () => {
    const { t, ids } = await world();
    const { reference: older } = await waitingDonation(t, ids.fundraiser, {
      ageMs: 5 * HOUR,
    });
    await waitingDonation(t, ids.fundraiser, { ageMs: 73 * HOUR });

    // Not a six-hourly run: the five-hour-old one waits.
    vi.setSystemTime(NOW + CHECK_EVERY_MS);
    await run(t);
    expect(verifiedReferences()).toEqual([]);

    vi.setSystemTime(NOW + 36 * CHECK_EVERY_MS);
    await run(t);
    expect(verifiedReferences()).toEqual([older]);
  });

  it("asks about the newest payments first", async () => {
    const { t, ids } = await world();
    onVerify = async (reference) =>
      verifyAnswer(reference, { status: "abandoned" });
    const old = await waitingDonation(t, ids.fundraiser, {
      ageMs: 90 * MINUTE,
    });
    const fresh = await waitingDonation(t, ids.fundraiser, {
      ageMs: 5 * MINUTE,
    });

    await run(t);

    expect(verifiedReferences()).toEqual([fresh.reference, old.reference]);
  });

  it("goes on to the rest when one payment can't be settled", async () => {
    const { t, ids } = await world();
    const bad = await waitingDonation(t, ids.fundraiser, {
      ageMs: 30 * MINUTE,
    });
    const good = await waitingDonation(t, ids.fundraiser, {
      ageMs: 10 * MINUTE,
    });
    onVerify = async (reference) =>
      reference === bad.reference
        ? json(
            { status: false, message: "Transaction reference not found" },
            404,
          )
        : verifyAnswer(reference);

    await run(t);

    expect((await t.run((ctx) => ctx.db.get(good.donationId)))?.status).toBe(
      "COMPLETED",
    );
    expect((await t.run((ctx) => ctx.db.get(bad.donationId)))?.status).toBe(
      "PENDING",
    );
    expect(await alertKinds(t)).toEqual([]);
  });

  it("raises an alert when Paystack couldn't be asked about anything, and stops after three tries", async () => {
    const { t, ids } = await world();
    for (let n = 0; n < 5; n += 1) {
      await waitingDonation(t, ids.fundraiser, { ageMs: (10 + n) * MINUTE });
    }
    onVerify = async () => json({ status: false, message: "Busy" }, 503);

    await expect(run(t)).rejects.toThrow("Paystack couldn't be asked");

    expect(paystackCalls("/transaction/verify/")).toHaveLength(3);
    expect(await alertKinds(t)).toEqual(["JOB_PAYSTACK_CHECK_FAILED"]);
  });

  it("clears that alert once a run works", async () => {
    const { t, ids } = await world();
    await waitingDonation(t, ids.fundraiser, { ageMs: 10 * MINUTE });
    onVerify = async () => json({ status: false, message: "Busy" }, 503);
    await expect(run(t)).rejects.toThrow();

    onVerify = async (reference) => verifyAnswer(reference);
    await run(t);

    const alerts = await t.run((ctx) => ctx.db.query("systemAlerts").collect());
    expect(alerts).toHaveLength(1);
    expect(alerts[0].status).toBe("RESOLVED");
  });

  it("tells staff when there are payments to check and no key", async () => {
    const { t, ids } = await world();
    await waitingDonation(t, ids.fundraiser, { ageMs: 10 * MINUTE });
    vi.stubEnv("PAYSTACK_SECRET_KEY", "");

    await expect(run(t)).rejects.toThrow();

    expect(await alertKinds(t)).toContain("PAYSTACK_NOT_CONFIGURED");
  });

  it("is quiet, and needs no key, when nothing is waiting", async () => {
    const { t } = await world();
    vi.stubEnv("PAYSTACK_SECRET_KEY", "");

    await run(t);

    expect(await alertKinds(t)).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
