/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { refundCompletedDonation } from "./lib/refunds";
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
  },
}));

const modules = import.meta.glob("./**/*.ts");

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-24T09:00:00Z"));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const settleScheduled = (t: T) =>
  t.finishAllScheduledFunctions(vi.runAllTimers);

const world = () => seedPayoutWorld(convexTest(schema, modules));

// What the checkout will insert once Paystack is wired in (a later step).
async function pendingPaystackDonation(
  t: T,
  fundraiserId: Id<"fundraisers">,
  net: number,
  paystackReference: string,
) {
  return await t.run((ctx) =>
    ctx.db.insert("donations", {
      fundraiserId,
      isAnonymous: false,
      grossAmount: net,
      currency: "KES",
      provider: "PAYSTACK",
      paystackReference,
      platformFeeRate: 0,
      platformFeeAmount: 0,
      netAmount: net,
      status: "PENDING",
      payoutStatus: "NOT_YET_PAYABLE",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }),
  );
}

describe("a Paystack donation", () => {
  it("is found by the reference Paystack sends back", async () => {
    const { t, ids } = await world();
    const first = await pendingPaystackDonation(
      t,
      ids.fundraiser,
      500,
      "ref-1",
    );
    await pendingPaystackDonation(t, ids.fundraiser, 700, "ref-2");

    const found = await t.run((ctx) =>
      ctx.db
        .query("donations")
        .withIndex("by_paystackReference", (q) =>
          q.eq("paystackReference", "ref-1"),
        )
        .unique(),
    );
    expect(found?._id).toBe(first);
    expect(found?.provider).toBe("PAYSTACK");
  });

  it("is withdrawable at once when it completes", async () => {
    const { t, ids } = await world();
    const donationId = await pendingPaystackDonation(
      t,
      ids.fundraiser,
      800,
      "ref-1",
    );

    await t.mutation(internal.donations.markDonationCompleted, {
      donationId,
      providerTransactionCode: "ref-1",
      paymentMethod: "MPESA",
    });
    await settleScheduled(t);

    expect(await figures(t, ids.fundraiser)).toEqual({
      settledNet: 800,
      pendingNet: 0,
      reserved: 0,
      paid: 0,
    });
  });

  it("comes back out of the balance when it is refunded", async () => {
    const { t, ids } = await world();
    const donationId = await pendingPaystackDonation(
      t,
      ids.fundraiser,
      800,
      "ref-1",
    );
    await t.mutation(internal.donations.markDonationCompleted, { donationId });
    await settleScheduled(t);

    const outcome = await t.run((ctx) =>
      refundCompletedDonation(ctx, {
        donationId,
        source: "STAFF",
        reason: "Donor asked for it back",
      }),
    );
    await settleScheduled(t);

    expect(outcome.outcome).toBe("refunded");
    expect(await figures(t, ids.fundraiser)).toEqual({
      settledNet: 0,
      pendingNet: 0,
      reserved: 0,
      paid: 0,
    });
  });
});
