/// <reference types="vite/client" />
import { convexTest, type TestConvex } from "convex-test";
import { describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { api } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  FEATURED_GRID_COUNT,
  SPOTLIGHT_COUNT,
} from "@gouplift/shared/featured-fundraisers";

// The query is public, but the module it lives in imports the auth component,
// which needs a running Better Auth deployment.
vi.mock("./auth", () => ({
  authComponent: { safeGetAuthUser: async () => null },
}));

const modules = import.meta.glob("./**/*.ts");
type T = TestConvex<typeof schema>;
type Fundraiser = Doc<"fundraisers">;

const DAY = 24 * 60 * 60 * 1000;
// Monday 14 December 2026, 00:00 in Nairobi (UTC+3).
const MONDAY = Date.UTC(2026, 11, 13, 21, 0, 0);
const NOW = MONDAY + 2 * DAY;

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
      createdAt: NOW,
      updatedAt: NOW,
    }),
  );
  return { t, creator };
}

function add(
  t: T,
  creator: Id<"users">,
  title: string,
  fields: Partial<Fundraiser> = {},
) {
  return t.run((ctx) =>
    ctx.db.insert("fundraisers", {
      creatorId: creator,
      beneficiaryType: "SELF",
      title,
      story: "A story that is long enough to be a story.",
      type: "MEDICAL",
      goalAmount: 100_000,
      currency: "KES",
      amountRaised: 0,
      donorCount: 0,
      status: "ACTIVE",
      isPrivate: false,
      isVerified: false,
      coverImage: "https://images.example.test/cover.jpg",
      createdAt: NOW,
      updatedAt: NOW,
      ...fields,
    }),
  );
}

const featured = (t: T, now = NOW) =>
  t.query(api.fundraiser.listFeaturedFundraisers, { now });

const titles = (list: { title: string }[]) => list.map((f) => f.title);

async function addMany(t: T, creator: Id<"users">, count: number) {
  for (let i = 1; i <= count; i++) {
    await add(t, creator, `P${String(i).padStart(2, "0")}`);
  }
}

describe("listFeaturedFundraisers: who can be featured", () => {
  it("never features a draft, finished, private, suspended, ended or not-yet-started one", async () => {
    const { t, creator } = await setup();
    await add(t, creator, "Live");
    await add(t, creator, "Draft", { status: "DRAFT" });
    await add(t, creator, "Finished", { status: "COMPLETED" });
    await add(t, creator, "Private", { isPrivate: true });
    await add(t, creator, "Suspended", { isFlagged: true });
    await add(t, creator, "Ended", { endDate: NOW - 1 });
    await add(t, creator, "Not yet", { startDate: NOW + 1 });

    const { spotlight, more } = await featured(t);
    expect(titles(spotlight)).toEqual(["Live"]);
    expect(more).toEqual([]);
  });

  it("returns nothing, not an error, when there are no fundraisers", async () => {
    const { t } = await setup();
    expect(await featured(t)).toEqual({ spotlight: [], more: [] });
  });
});

describe("listFeaturedFundraisers: the slideshow", () => {
  it("has at most five, and the grid has at most six others", async () => {
    const { t, creator } = await setup();
    await addMany(t, creator, 14);

    const { spotlight, more } = await featured(t);
    expect(spotlight).toHaveLength(SPOTLIGHT_COUNT);
    expect(more).toHaveLength(FEATURED_GRID_COUNT);
    const all = [...spotlight, ...more].map((f) => f._id);
    expect(new Set(all).size).toBe(all.length);
  });

  it("only features ones with a photo while there are some", async () => {
    const { t, creator } = await setup();
    await add(t, creator, "Photo A");
    await add(t, creator, "Photo B");
    await add(t, creator, "No photo", { coverImage: undefined });

    const { spotlight, more } = await featured(t);
    expect(titles(spotlight).sort()).toEqual(["Photo A", "Photo B"]);
    // It still shows up, in the grid.
    expect(titles(more)).toEqual(["No photo"]);
  });

  it("falls back to ones without a photo when none has one", async () => {
    const { t, creator } = await setup();
    await add(t, creator, "Plain 1", { coverImage: undefined });
    await add(t, creator, "Plain 2", { coverImage: undefined });

    const { spotlight } = await featured(t);
    expect(titles(spotlight).sort()).toEqual(["Plain 1", "Plain 2"]);
  });

  it("is the same five all week", async () => {
    const { t, creator } = await setup();
    await addMany(t, creator, 12);

    const monday = titles((await featured(t, MONDAY)).spotlight);
    const midweek = titles((await featured(t, MONDAY + 3 * DAY)).spotlight);
    const sundayNight = titles(
      (await featured(t, MONDAY + 7 * DAY - 60_000)).spotlight,
    );
    expect(midweek).toEqual(monday);
    expect(sundayNight).toEqual(monday);
  });

  it("changes on Monday, and the next five are different ones", async () => {
    const { t, creator } = await setup();
    await addMany(t, creator, 12);

    const thisWeek = titles((await featured(t, MONDAY)).spotlight);
    const nextWeek = titles((await featured(t, MONDAY + 7 * DAY)).spotlight);
    expect(nextWeek).toHaveLength(SPOTLIGHT_COUNT);
    expect(nextWeek.filter((title) => thisWeek.includes(title))).toEqual([]);
  });

  it("gives every one of them a turn within a few weeks", async () => {
    const { t, creator } = await setup();
    await addMany(t, creator, 12);

    const seen = new Set<string>();
    for (let week = 0; week < 3; week++) {
      for (const title of titles(
        (await featured(t, MONDAY + week * 7 * DAY)).spotlight,
      )) {
        seen.add(title);
      }
    }
    expect(seen.size).toBe(12);
  });
});
