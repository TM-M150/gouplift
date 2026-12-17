/// <reference types="vite/client" />
import { convexTest, type TestConvex } from "convex-test";
import { describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { api } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { BROWSE_MAX } from "@gouplift/shared/fundraiser-browse";

// The browse query is public, but the module it lives in imports the auth
// component, which needs a running Better Auth deployment.
vi.mock("./auth", () => ({
  authComponent: { safeGetAuthUser: async () => null },
}));

const modules = import.meta.glob("./**/*.ts");
type T = TestConvex<typeof schema>;
type Fundraiser = Doc<"fundraisers">;

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 10, 9, 7, 0, 0);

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
      createdAt: NOW,
      updatedAt: NOW,
      ...fields,
    }),
  );
}

type Args = Partial<(typeof api.fundraiser.browseFundraisers)["_args"]>;

async function browse(t: T, args: Args = {}) {
  return t.query(api.fundraiser.browseFundraisers, {
    sort: "newest",
    now: NOW,
    ...args,
  });
}

const titles = (result: { fundraisers: { title: string }[] }) =>
  result.fundraisers.map((f) => f.title);

describe("browseFundraisers: what is listed", () => {
  it("lists only active, public, unflagged fundraisers", async () => {
    const { t, creator } = await setup();
    await add(t, creator, "Live");
    await add(t, creator, "Draft", { status: "DRAFT" });
    await add(t, creator, "Finished", { status: "COMPLETED" });
    await add(t, creator, "Private", { isPrivate: true });
    await add(t, creator, "Suspended", { isFlagged: true });

    expect(titles(await browse(t))).toEqual(["Live"]);
  });

  it("leaves out one that has ended or hasn't started, keeps open-ended ones", async () => {
    const { t, creator } = await setup();
    await add(t, creator, "Open", { endDate: NOW + DAY });
    await add(t, creator, "No end date");
    await add(t, creator, "Ended", { endDate: NOW - 1 });
    await add(t, creator, "Ends right now", { endDate: NOW });
    await add(t, creator, "Not yet", { startDate: NOW + DAY });
    await add(t, creator, "Started", { startDate: NOW - DAY });

    expect(titles(await browse(t)).sort()).toEqual([
      "No end date",
      "Open",
      "Started",
    ]);
  });

  it("narrows to one category, and an unknown one is empty, not an error", async () => {
    const { t, creator } = await setup();
    await add(t, creator, "Surgery", { type: "MEDICAL" });
    await add(t, creator, "Fees", { type: "EDUCATION" });

    expect(titles(await browse(t, { type: "EDUCATION" }))).toEqual(["Fees"]);
    expect(await browse(t, { type: "NOT_A_CATEGORY" })).toEqual({
      hasMore: false,
      fundraisers: [],
    });
  });

  it("says nothing about a private fundraiser's category either", async () => {
    const { t, creator } = await setup();
    await add(t, creator, "Hidden", { type: "SPORTS", isPrivate: true });

    expect((await browse(t, { type: "SPORTS" })).fundraisers).toEqual([]);
  });

  it("gives what a card needs, including when it ends", async () => {
    const { t, creator } = await setup();
    await add(t, creator, "Card", {
      location: "Nakuru",
      amountRaised: 2_500,
      donorCount: 3,
      endDate: NOW + 5 * DAY,
    });

    const [card] = (await browse(t)).fundraisers;
    expect(card).toMatchObject({
      title: "Card",
      location: "Nakuru",
      goalAmount: 100_000,
      amountRaised: 2_500,
      donorCount: 3,
      currency: "KES",
      endDate: NOW + 5 * DAY,
      coverImageUrl: null,
    });
  });
});

describe("browseFundraisers: order", () => {
  it("ending soon: nearest end date first, open-ended last", async () => {
    const { t, creator } = await setup();
    await add(t, creator, "Never");
    await add(t, creator, "Later", { endDate: NOW + 30 * DAY });
    await add(t, creator, "Soon", { endDate: NOW + 2 * DAY });

    expect(titles(await browse(t, { sort: "ending_soon" }))).toEqual([
      "Soon",
      "Later",
      "Never",
    ]);
  });

  it("most raised: biggest amount first", async () => {
    const { t, creator } = await setup();
    await add(t, creator, "Small", { amountRaised: 1_000 });
    await add(t, creator, "Big", { amountRaised: 80_000 });
    await add(t, creator, "Middle", { amountRaised: 20_000 });

    expect(titles(await browse(t, { sort: "most_raised" }))).toEqual([
      "Big",
      "Middle",
      "Small",
    ]);
  });

  it("closest to goal: most of the way there first, reached goals last", async () => {
    const { t, creator } = await setup();
    await add(t, creator, "Reached", { amountRaised: 120_000 });
    await add(t, creator, "Nearly", { amountRaised: 96_000 });
    await add(t, creator, "Started", { amountRaised: 10_000 });

    expect(titles(await browse(t, { sort: "closest_to_goal" }))).toEqual([
      "Nearly",
      "Started",
      "Reached",
    ]);
  });
});

describe("browseFundraisers: how many", () => {
  it("sends everything when there is room, and says there is no more", async () => {
    const { t, creator } = await setup();
    for (let i = 0; i < 3; i++) {
      await add(t, creator, `Fundraiser ${i}`);
    }

    const result = await browse(t);
    expect(result.fundraisers).toHaveLength(3);
    expect(result.hasMore).toBe(false);
  });

  it("stops at the most a list holds and says there is more", async () => {
    const { t, creator } = await setup();
    for (let i = 0; i < BROWSE_MAX + 2; i++) {
      await add(t, creator, `Fundraiser ${i}`);
    }

    const result = await browse(t);
    expect(result.fundraisers).toHaveLength(BROWSE_MAX);
    expect(result.hasMore).toBe(true);
  });
});
