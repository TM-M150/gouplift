/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { api } from "./_generated/api";
import { safeGetConfirmedAuthUser } from "./lib/phoneConfirmed";
import { getCurrentUserDoc, getStaffUser, requireStaff } from "./lib/staff";
import { seedPayoutWorld } from "./payouts.fixtures";

// Until someone has confirmed their phone number with a code, the server treats
// them as signed out. These check that through the real functions, with the
// sign-in service stood in for by a list of what each account says about its
// number: confirmed, not confirmed, or (an older account) nothing at all.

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

describe("who counts as signed in", () => {
  it("is anyone whose number is confirmed", async () => {
    const w = await setup();
    const user = await w.asOwner.run((ctx) => safeGetConfirmedAuthUser(ctx));
    expect(user?._id).toBe("auth_owner");
  });

  it.each<Says>(["not confirmed", "nothing"])(
    "is nobody whose number is %s",
    async (state) => {
      const w = await setup();
      set("auth_owner", state);
      expect(await w.asOwner.run((ctx) => safeGetConfirmedAuthUser(ctx))).toBeNull();
    },
  );

  it("is nobody when nobody is signed in", async () => {
    const t = convexTest(schema, modules);
    expect(await t.run((ctx) => safeGetConfirmedAuthUser(ctx))).toBeNull();
  });

  it("takes effect as soon as the number is confirmed", async () => {
    const w = await setup();
    set("auth_owner", "not confirmed");
    expect(await w.asOwner.query(api.users.getCurrentUser, {})).toBeNull();
    set("auth_owner", "confirmed");
    expect(await w.asOwner.query(api.users.getCurrentUser, {})).toMatchObject({
      authUserId: "auth_owner",
    });
  });

  it("leaves other people alone", async () => {
    const w = await setup();
    set("auth_owner", "not confirmed");
    expect(await w.asStranger.query(api.users.getCurrentUser, {})).toMatchObject({
      authUserId: "auth_stranger",
    });
  });
});

describe("what an unconfirmed account can't do", () => {
  it("sees no profile of its own", async () => {
    const w = await setup();
    set("auth_owner", "not confirmed");
    expect(await w.asOwner.query(api.users.getCurrentUser, {})).toBeNull();
    expect(await w.asOwner.run((ctx) => getCurrentUserDoc(ctx))).toBeNull();
  });

  it("keeps no staff powers, whatever its role", async () => {
    const w = await setup();
    expect(await w.asAdmin.run((ctx) => getStaffUser(ctx))).not.toBeNull();
    set("auth_admin", "not confirmed");
    expect(await w.asAdmin.run((ctx) => getStaffUser(ctx))).toBeNull();
    await expect(w.asAdmin.run((ctx) => requireStaff(ctx))).rejects.toThrow();
  });

  it("can't use a function that needs someone signed in", async () => {
    const w = await setup();
    // Reading one's own organizations, then asking to withdraw.
    set("auth_owner", "not confirmed");
    const mine = await w.asOwner.query(api.organizations.getMyOrganizations, {});
    expect(mine).toEqual([]);
    await expect(
      w.asOwner.mutation(api.payouts.requestPayout, {
        fundraiserId: w.ids.fundraiser,
        amount: 1000,
      }),
    ).rejects.toThrow(/signed in/i);
  });
});
