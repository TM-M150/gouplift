/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { COUNTY_MESSAGE } from "@gouplift/shared/constants/kenya-counties";

// The real auth component needs a running Better Auth deployment, so the
// mutations here read the identity convex-test attaches instead.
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

const DAY = 24 * 60 * 60 * 1000;
const STORY =
  "A story that is long enough to be a story, with plenty of detail.";

async function setup() {
  const t = convexTest(schema, modules);
  const creator = await t.run((ctx) =>
    ctx.db.insert("users", {
      authUserId: "auth_creator",
      email: "creator@example.test",
      displayName: "Creator",
      role: "USER",
      isPrivate: false,
      isVerified: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }),
  );
  return { t, creator, asCreator: t.withIdentity({ subject: "auth_creator" }) };
}

const newFundraiser = (overrides: Record<string, unknown> = {}) => ({
  title: "Water for Kajiado",
  type: "COMMUNITY_HARAMBEE",
  story: STORY,
  beneficiaryType: "SELF",
  goalAmount: 100000,
  currency: "KES",
  endDate: Date.now() + 30 * DAY,
  acceptedLegal: true,
  ...overrides,
});

describe("the county of a new fundraiser", () => {
  it("is stored when it is a county", async () => {
    const { t, asCreator } = await setup();
    const id = await asCreator.mutation(
      api.fundraiser.createFundraiser,
      newFundraiser({ location: "Kajiado" }),
    );
    expect((await t.run((ctx) => ctx.db.get(id)))?.location).toBe("Kajiado");
  });

  it("may be left out", async () => {
    const { t, asCreator } = await setup();
    const id = await asCreator.mutation(
      api.fundraiser.createFundraiser,
      newFundraiser(),
    );
    expect((await t.run((ctx) => ctx.db.get(id)))?.location).toBeUndefined();
  });

  it.each(["Kilimani", "nairobi", "Nairobi, Kenya", ""])(
    "turns away %j and creates nothing",
    async (place) => {
      const { t, asCreator } = await setup();
      await expect(
        asCreator.mutation(
          api.fundraiser.createFundraiser,
          newFundraiser({ location: place }),
        ),
      ).rejects.toThrow(COUNTY_MESSAGE);
      expect(
        await t.run((ctx) => ctx.db.query("fundraisers").collect()),
      ).toHaveLength(0);
    },
  );
});

describe("the county when editing a fundraiser", () => {
  const savedWith = async (location: string | undefined) => {
    const ctx = await setup();
    const id: Id<"fundraisers"> = await ctx.t.run((db) =>
      db.db.insert("fundraisers", {
        creatorId: ctx.creator,
        beneficiaryType: "SELF",
        title: "Water for Kajiado",
        story: STORY,
        type: "COMMUNITY_HARAMBEE",
        goalAmount: 100000,
        currency: "KES",
        amountRaised: 0,
        donorCount: 0,
        status: "ACTIVE",
        isPrivate: false,
        isVerified: false,
        location,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }),
    );
    const edit = (changes: Record<string, unknown>) =>
      ctx.asCreator.mutation(api.fundraiser.updateFundraiser, {
        fundraiserId: id,
        title: "Water for Kajiado",
        story: STORY,
        type: "COMMUNITY_HARAMBEE",
        goalAmount: 100000,
        ...changes,
      });
    const place = async () =>
      (await ctx.t.run((db) => db.db.get(id)))?.location;
    return { edit, place };
  };

  it("can change to another county", async () => {
    const { edit, place } = await savedWith("Nairobi");
    await edit({ location: "Mombasa" });
    expect(await place()).toBe("Mombasa");
  });

  it("can set a county where there was none", async () => {
    const { edit, place } = await savedWith(undefined);
    await edit({ location: "Kisumu" });
    expect(await place()).toBe("Kisumu");
  });

  it("cannot change to a place that is not a county", async () => {
    const { edit, place } = await savedWith("Nairobi");
    await expect(edit({ location: "Kilimani" })).rejects.toThrow(
      COUNTY_MESSAGE,
    );
    expect(await place()).toBe("Nairobi");
  });

  it("lets an older, typed place stay while something else changes", async () => {
    const { edit, place } = await savedWith("Kilimani");
    await edit({ title: "Water for Kajiado!", location: "Kilimani" });
    expect(await place()).toBe("Kilimani");
  });

  it("does not let an older, typed place be swapped for another typed one", async () => {
    const { edit, place } = await savedWith("Kilimani");
    await expect(edit({ location: "Westlands" })).rejects.toThrow(
      COUNTY_MESSAGE,
    );
    expect(await place()).toBe("Kilimani");
  });

  it("can move an older, typed place to a county", async () => {
    const { edit, place } = await savedWith("Kilimani");
    await edit({ location: "Nairobi" });
    expect(await place()).toBe("Nairobi");
  });
});
