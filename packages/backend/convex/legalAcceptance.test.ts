/// <reference types="vite/client" />
import { convexTest, type TestConvex } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  LEGAL_ACCEPT_REQUIRED_MESSAGE,
  LEGAL_VERSION,
  OTHERS_CONSENT_REQUIRED_MESSAGE,
} from "@gouplift/shared/legal";

// The real auth component needs a running Better Auth deployment, so these
// functions read the identity convex-test attaches instead.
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
type T = TestConvex<typeof schema>;

const NOW = new Date("2026-12-31T10:00:00Z").getTime();
const DAY = 24 * 60 * 60 * 1000;
const ORIGIN = "http://localhost:3000";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  // Paystack is set up, so its checkout gets as far as writing the donation.
  vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_test_legal_acceptance");
  vi.stubEnv("ALLOWED_APP_ORIGINS", ORIGIN);
  // Nothing here may reach a payment provider.
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw new Error("network is off in this test");
    }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

// The test clock moves a millisecond or so between calls, so "now" is a window.
function expectStampedNow(value: number | undefined) {
  expect(value).toBeGreaterThanOrEqual(NOW);
  expect(value! - NOW).toBeLessThan(1000);
}

async function setup() {
  const t = convexTest(schema, modules);
  const userId = await t.run((ctx) =>
    ctx.db.insert("users", {
      authUserId: "auth_organizer",
      email: "organizer@example.test",
      displayName: "Organizer",
      role: "USER",
      isPrivate: false,
      isVerified: false,
      createdAt: NOW,
      updatedAt: NOW,
    }),
  );
  const fundraiserId = await t.run((ctx) =>
    ctx.db.insert("fundraisers", {
      creatorId: userId,
      beneficiaryType: "SELF",
      title: "Water for Kajiado",
      story:
        "A story that is long enough to be a story, with plenty of detail.",
      type: "COMMUNITY_HARAMBEE",
      goalAmount: 100000,
      amountRaised: 0,
      donorCount: 0,
      currency: "KES",
      status: "ACTIVE",
      isPrivate: false,
      isVerified: false,
      endDate: NOW + 30 * DAY,
      createdAt: NOW,
      updatedAt: NOW,
    }),
  );
  return {
    t,
    userId,
    fundraiserId,
    asOrganizer: t.withIdentity({ subject: "auth_organizer" }),
  };
}

const donationRows = (t: T) =>
  t.run((ctx) => ctx.db.query("donations").collect());
const userRow = (t: T, id: Id<"users">) => t.run((ctx) => ctx.db.get(id));

describe("accepting the terms at sign-up (users:acceptLegal)", () => {
  it("saves when, and which version", async () => {
    const { t, userId, asOrganizer } = await setup();

    await asOrganizer.mutation(api.users.acceptLegal, {});

    const user = await userRow(t, userId);
    expectStampedNow(user?.legalAcceptedAt);
    expect(user?.legalAcceptedVersion).toBe(LEGAL_VERSION);
  });

  it("keeps the first time when the same version is accepted again", async () => {
    const { t, userId, asOrganizer } = await setup();
    await asOrganizer.mutation(api.users.acceptLegal, {});
    const first = (await userRow(t, userId))?.legalAcceptedAt;

    vi.setSystemTime(NOW + 5 * DAY);
    await asOrganizer.mutation(api.users.acceptLegal, {});

    expect((await userRow(t, userId))?.legalAcceptedAt).toBe(first);
  });

  it("records a newer version over an older one", async () => {
    const { t, userId, asOrganizer } = await setup();
    await t.run((ctx) =>
      ctx.db.patch(userId, {
        legalAcceptedAt: NOW - 100 * DAY,
        legalAcceptedVersion: "2020-01-01",
      }),
    );

    await asOrganizer.mutation(api.users.acceptLegal, {});

    const user = await userRow(t, userId);
    expectStampedNow(user?.legalAcceptedAt);
    expect(user?.legalAcceptedVersion).toBe(LEGAL_VERSION);
  });

  it("is refused when nobody is signed in", async () => {
    const { t } = await setup();
    await expect(t.mutation(api.users.acceptLegal, {})).rejects.toThrow(
      /signed in/,
    );
  });
});

describe("starting a fundraiser", () => {
  const newFundraiser = (overrides: Record<string, unknown> = {}) => ({
    title: "Water for Kajiado",
    type: "COMMUNITY_HARAMBEE",
    story: "A story that is long enough to be a story, with plenty of detail.",
    beneficiaryType: "SELF",
    goalAmount: 100000,
    currency: "KES",
    endDate: NOW + 30 * DAY,
    ...overrides,
  });
  const fundraiserCount = (t: T) =>
    t.run(async (ctx) => (await ctx.db.query("fundraisers").collect()).length);

  it.each([undefined, false])(
    "is refused, and creates nothing, when the box is %s",
    async (accepted) => {
      const { t, userId, asOrganizer } = await setup();
      const before = await fundraiserCount(t);

      await expect(
        asOrganizer.mutation(
          api.fundraiser.createFundraiser,
          newFundraiser({ acceptedLegal: accepted }),
        ),
      ).rejects.toThrow(LEGAL_ACCEPT_REQUIRED_MESSAGE);

      expect(await fundraiserCount(t)).toBe(before);
      expect((await userRow(t, userId))?.legalAcceptedAt).toBeUndefined();
    },
  );

  it("saves the time and version on the fundraiser and on the person", async () => {
    const { t, userId, asOrganizer } = await setup();

    const id = await asOrganizer.mutation(
      api.fundraiser.createFundraiser,
      newFundraiser({ acceptedLegal: true }),
    );

    const fundraiser = await t.run((ctx) => ctx.db.get(id));
    expectStampedNow(fundraiser?.legalAcceptedAt);
    expect(fundraiser?.legalVersion).toBe(LEGAL_VERSION);
    const user = await userRow(t, userId);
    expectStampedNow(user?.legalAcceptedAt);
    expect(user?.legalAcceptedVersion).toBe(LEGAL_VERSION);
  });

  it("asks again for the next fundraiser: an earlier agreement doesn't carry over", async () => {
    const { asOrganizer } = await setup();
    await asOrganizer.mutation(
      api.fundraiser.createFundraiser,
      newFundraiser({ acceptedLegal: true }),
    );

    await expect(
      asOrganizer.mutation(api.fundraiser.createFundraiser, newFundraiser()),
    ).rejects.toThrow(LEGAL_ACCEPT_REQUIRED_MESSAGE);
  });
});

describe("raising money for someone else", () => {
  const forSomeoneElse = (overrides: Record<string, unknown> = {}) => ({
    title: "Treatment for Amani",
    type: "MEDICAL",
    story: "A story that is long enough to be a story, with plenty of detail.",
    beneficiaryType: "SOMEONE_ELSE",
    beneficiaryName: "Amani Otieno",
    goalAmount: 100000,
    currency: "KES",
    endDate: NOW + 30 * DAY,
    acceptedLegal: true,
    ...overrides,
  });
  const fundraiserRows = (t: T) =>
    t.run((ctx) => ctx.db.query("fundraisers").collect());

  it.each([undefined, false])(
    "is refused, and creates nothing, when consent is %s",
    async (confirmed) => {
      const { t, asOrganizer } = await setup();
      const before = (await fundraiserRows(t)).length;

      await expect(
        asOrganizer.mutation(
          api.fundraiser.createFundraiser,
          forSomeoneElse({ confirmedOthersConsent: confirmed }),
        ),
      ).rejects.toThrow(OTHERS_CONSENT_REQUIRED_MESSAGE);

      expect(await fundraiserRows(t)).toHaveLength(before);
    },
  );

  it("saves when the organizer confirmed, once they do", async () => {
    const { t, asOrganizer } = await setup();

    const id = await asOrganizer.mutation(
      api.fundraiser.createFundraiser,
      forSomeoneElse({ confirmedOthersConsent: true }),
    );

    const fundraiser = await t.run((ctx) => ctx.db.get(id));
    expectStampedNow(fundraiser?.othersConsentAt);
    // Still recorded alongside the Terms agreement, not instead of it.
    expect(fundraiser?.legalVersion).toBe(LEGAL_VERSION);
  });

  it("still needs the Terms box, whatever the consent says", async () => {
    const { t, asOrganizer } = await setup();
    const before = (await fundraiserRows(t)).length;

    await expect(
      asOrganizer.mutation(
        api.fundraiser.createFundraiser,
        forSomeoneElse({
          acceptedLegal: false,
          confirmedOthersConsent: true,
        }),
      ),
    ).rejects.toThrow(LEGAL_ACCEPT_REQUIRED_MESSAGE);
    expect(await fundraiserRows(t)).toHaveLength(before);
  });

  it("asks again for the next one: an earlier confirmation doesn't carry over", async () => {
    const { asOrganizer } = await setup();
    await asOrganizer.mutation(
      api.fundraiser.createFundraiser,
      forSomeoneElse({ confirmedOthersConsent: true }),
    );

    await expect(
      asOrganizer.mutation(api.fundraiser.createFundraiser, forSomeoneElse()),
    ).rejects.toThrow(OTHERS_CONSENT_REQUIRED_MESSAGE);
  });

  it.each([
    ["SELF", {}],
    ["ORGANIZATION", { organizationName: "Kajiado Water Trust" }],
  ])(
    "asks for nothing on a fundraiser that is for %s, and saves no confirmation",
    async (beneficiaryType, extra) => {
      const { t, asOrganizer } = await setup();

      const id = await asOrganizer.mutation(
        api.fundraiser.createFundraiser,
        forSomeoneElse({
          beneficiaryType,
          beneficiaryName: undefined,
          // Sent even though it isn't needed: it must not be recorded.
          confirmedOthersConsent: true,
          ...extra,
        }),
      );

      const fundraiser = await t.run((ctx) => ctx.db.get(id));
      expect(fundraiser).not.toBeNull();
      expect(fundraiser?.othersConsentAt).toBeUndefined();
    },
  );

  it("doesn't need the confirmation on a fundraiser for yourself", async () => {
    const { asOrganizer } = await setup();

    await expect(
      asOrganizer.mutation(
        api.fundraiser.createFundraiser,
        forSomeoneElse({ beneficiaryType: "SELF", beneficiaryName: undefined }),
      ),
    ).resolves.toBeTruthy();
  });
});

describe("donating", () => {
  const donorArgs = (fundraiserId: Id<"fundraisers">) => ({
    fundraiserId,
    isAnonymous: false,
    donorEmail: "donor@example.test",
    origin: ORIGIN,
  });
  const fxRate = (t: T) =>
    t.run((ctx) =>
      ctx.db.insert("fxRates", {
        pair: "USD_KES",
        rate: 130,
        fetchedAt: Date.now(),
      }),
    );
  const checkouts = {
    SasaPay: (t: T, id: Id<"fundraisers">, extra: object) =>
      t.action(api.donations.startDonationCheckout, {
        ...donorArgs(id),
        grossAmount: 500,
        ...extra,
      }),
    Paystack: (t: T, id: Id<"fundraisers">, extra: object) =>
      t.action(api.paystack.startPaystackCheckout, {
        ...donorArgs(id),
        grossAmount: 500,
        ...extra,
      }),
    PayPal: (t: T, id: Id<"fundraisers">, extra: object) =>
      t.action(api.paypal.startPayPalCheckout, {
        ...donorArgs(id),
        amountUsd: 10,
        ...extra,
      }),
  };

  describe.each(Object.keys(checkouts) as (keyof typeof checkouts)[])(
    "with %s",
    (name) => {
      it.each([undefined, false])(
        "is refused, creating nothing and using no allowance, when the box is %s",
        async (accepted) => {
          const { t, fundraiserId } = await setup();
          await fxRate(t);

          await expect(
            checkouts[name](
              t,
              fundraiserId,
              accepted === undefined ? {} : { acceptedLegal: accepted },
            ),
          ).rejects.toThrow(LEGAL_ACCEPT_REQUIRED_MESSAGE);

          expect(await donationRows(t)).toHaveLength(0);
          expect(
            await t.run((ctx) => ctx.db.query("rateLimits").collect()),
          ).toHaveLength(0);
        },
      );

      it("saves the time and version on the donation once it is ticked", async () => {
        const { t, fundraiserId } = await setup();
        await fxRate(t);

        // The payment provider can't be reached here, so the call fails after
        // the pending donation is written, which is the part checked.
        await expect(
          checkouts[name](t, fundraiserId, { acceptedLegal: true }),
        ).rejects.toThrow();

        const rows = await donationRows(t);
        expect(rows).toHaveLength(1);
        expectStampedNow(rows[0].legalAcceptedAt);
        expect(rows[0].legalVersion).toBe(LEGAL_VERSION);
      });
    },
  );

  it("the pending donations themselves leave no record unless told one was given", async () => {
    const { t, fundraiserId } = await setup();

    const id = await t.mutation(internal.donations.createPendingDonation, {
      fundraiserId,
      grossAmount: 500,
      currency: "KES",
      isAnonymous: false,
      donorEmail: "donor@example.test",
    });

    const row = await t.run((ctx) => ctx.db.get(id));
    expect(row?.legalAcceptedAt).toBeUndefined();
    expect(row?.legalVersion).toBeUndefined();
  });
});
