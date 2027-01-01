/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { api } from "./_generated/api";
import { requireConfirmedPhone } from "./lib/phoneConfirmed";
import { FUNDRAISER_NEEDS_PHONE_MESSAGE } from "@gouplift/shared/phone";
import { seedPayoutWorld } from "./payouts.fixtures";

// Starting a fundraiser needs a phone number the person has confirmed with a
// code. Nothing else does. These run the real functions, with the sign-in
// service stood in for by a list of what each account says about its number:
// confirmed, not confirmed, or (an older account) nothing at all.

type Says = "confirmed" | "not confirmed" | "nothing";
const says = vi.hoisted(() => new Map<string, string>());

vi.mock("./auth", () => ({
  authComponent: {
    safeGetAuthUser: async (ctx: {
      auth: { getUserIdentity: () => Promise<{ subject: string } | null> };
    }) => {
      const identity = await ctx.auth.getUserIdentity();
      if (!identity) return null;
      const state = says.get(identity.subject) ?? "confirmed";
      return {
        _id: identity.subject,
        emailVerified: true,
        ...(state === "confirmed" ? { phoneNumberVerified: true } : {}),
        ...(state === "not confirmed" ? { phoneNumberVerified: false } : {}),
      };
    },
  },
}));

const modules = import.meta.glob("./**/*.ts");

beforeEach(() => {
  says.clear();
});

const setup = async () => seedPayoutWorld(convexTest(schema, modules));
const set = (authUserId: string, state: Says) => says.set(authUserId, state);

const DAY = 24 * 60 * 60 * 1000;
const newFundraiser = () => ({
  title: "Water for Kajiado",
  type: "COMMUNITY_HARAMBEE",
  story: "A story that is long enough to be a story, with plenty of detail.",
  beneficiaryType: "SELF",
  goalAmount: 100000,
  currency: "KES",
  endDate: Date.now() + 30 * DAY,
  acceptedLegal: true,
});

describe("the rule", () => {
  it("lets a confirmed number through", () => {
    expect(() =>
      requireConfirmedPhone({ phoneNumberVerified: true }),
    ).not.toThrow();
  });

  it.each([
    ["not confirmed", { phoneNumberVerified: false }],
    ["empty", { phoneNumberVerified: null }],
    ["missing (an older account)", {}],
  ])("stops a number that is %s", (_name, user) => {
    expect(() => requireConfirmedPhone(user)).toThrow(
      FUNDRAISER_NEEDS_PHONE_MESSAGE,
    );
  });
});

describe("starting a fundraiser", () => {
  it("works once the number is confirmed", async () => {
    const w = await setup();
    const id = await w.asOwner.mutation(
      api.fundraiser.createFundraiser,
      newFundraiser(),
    );
    expect(id).toBeTruthy();
  });

  it.each<Says>(["not confirmed", "nothing"])(
    "is refused when the number is %s, and nothing is created",
    async (state) => {
      const w = await setup();
      const before = await w.t.run((ctx) =>
        ctx.db.query("fundraisers").collect(),
      );
      set("auth_owner", state);
      await expect(
        w.asOwner.mutation(api.fundraiser.createFundraiser, newFundraiser()),
      ).rejects.toThrow(FUNDRAISER_NEEDS_PHONE_MESSAGE);
      const after = await w.t.run((ctx) =>
        ctx.db.query("fundraisers").collect(),
      );
      expect(after).toHaveLength(before.length);
    },
  );

  it("works the moment the number is confirmed", async () => {
    const w = await setup();
    set("auth_owner", "not confirmed");
    await expect(
      w.asOwner.mutation(api.fundraiser.createFundraiser, newFundraiser()),
    ).rejects.toThrow(FUNDRAISER_NEEDS_PHONE_MESSAGE);
    set("auth_owner", "confirmed");
    await expect(
      w.asOwner.mutation(api.fundraiser.createFundraiser, newFundraiser()),
    ).resolves.toBeTruthy();
  });

  it("still asks people who aren't signed in to sign in first", async () => {
    const t = convexTest(schema, modules);
    await expect(
      t.mutation(api.fundraiser.createFundraiser, newFundraiser()),
    ).rejects.toThrow(/signed in/i);
  });

  it("leaves other people alone", async () => {
    const w = await setup();
    set("auth_owner", "not confirmed");
    await expect(
      w.asStranger.mutation(api.fundraiser.createFundraiser, newFundraiser()),
    ).resolves.toBeTruthy();
  });
});

describe("everything else works without a confirmed number", () => {
  it("shows the person their own profile", async () => {
    const w = await setup();
    set("auth_owner", "not confirmed");
    expect(await w.asOwner.query(api.users.getCurrentUser, {})).toMatchObject({
      authUserId: "auth_owner",
    });
  });

  it("lets them read their own organizations", async () => {
    const w = await setup();
    set("auth_owner", "nothing");
    await expect(
      w.asOwner.query(api.organizations.listMyOrganizations, {}),
    ).resolves.toEqual(expect.any(Array));
  });
});
