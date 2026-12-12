/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { api } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  PUBLIC_HISTORY_SCAN_LIMIT,
  PUBLIC_PAST_FUNDRAISER_LIMIT,
} from "./lib/publicOrganizations";

// The real auth component needs a running Better Auth deployment, and the
// history query is public, so a signed-out stand-in is all it needs.
vi.mock("./auth", () => ({
  authComponent: { safeGetAuthUser: async () => null },
}));

const modules = import.meta.glob("./**/*.ts");

const NOW = Date.parse("2026-12-05T09:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

type Status = Doc<"fundraisers">["status"];

// Wema Centre (verified) and another organization, with a helper to add
// fundraisers to either. Money is KES unless a test says otherwise.
async function setup() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const owner = await ctx.db.insert("users", {
      authUserId: "auth_owner",
      email: "owner@example.test",
      displayName: "Olive Owner",
      role: "USER",
      isPrivate: false,
      isVerified: false,
      createdAt: NOW - 400 * DAY,
      updatedAt: NOW - 400 * DAY,
    });
    const organization = (name: string, slug: string) =>
      ctx.db.insert("organizations", {
        name,
        slug,
        verificationStatus: "VERIFIED",
        createdBy: owner,
        createdAt: NOW - 300 * DAY,
        updatedAt: NOW - 300 * DAY,
      });
    return {
      owner,
      wema: await organization("Wema Centre", "wema-centre"),
      kijani: await organization("Kijani Trust", "kijani-trust"),
    };
  });

  const add = (
    organizationId: Id<"organizations">,
    title: string,
    extra: Partial<Doc<"fundraisers">> = {},
  ) =>
    t.run((ctx) =>
      ctx.db.insert("fundraisers", {
        creatorId: ids.owner,
        organizationId,
        beneficiaryType: "ORGANIZATION",
        title,
        story: "A story that is long enough to be a story, and it goes on.",
        type: "COMMUNITY_HARAMBEE",
        goalAmount: 100000,
        currency: "KES",
        amountRaised: 25000,
        donorCount: 10,
        status: "ACTIVE",
        isPrivate: false,
        isVerified: false,
        createdAt: NOW - 10 * DAY,
        updatedAt: NOW - 10 * DAY,
        ...extra,
      }),
    );
  const withStatus = (title: string, status: Status, extra = {}) =>
    add(ids.wema, title, { status, ...extra });
  const history = (organizationId = ids.wema) =>
    t.query(api.organizations.getOrganizationHistory, { organizationId });

  return { t, ids, add, withStatus, history };
}

describe("an organization's history on its public page", () => {
  it("has nothing for an organization with no fundraisers", async () => {
    const { history } = await setup();
    expect(await history()).toEqual({
      totals: { fundraisers: 0, donations: 0, byCurrency: [] },
      partial: false,
      past: [],
      pastCount: 0,
    });
  });

  it("adds up running, paused and finished fundraisers", async () => {
    const { withStatus, history } = await setup();
    await withStatus("Running", "ACTIVE", {
      amountRaised: 10000,
      donorCount: 4,
    });
    await withStatus("Paused", "PAUSED", {
      amountRaised: 20000,
      donorCount: 6,
    });
    await withStatus("Done", "COMPLETED", {
      amountRaised: 30000,
      donorCount: 8,
    });
    await withStatus("Ended", "EXPIRED", {
      amountRaised: 40000,
      donorCount: 10,
    });

    const { totals, partial } = await history();
    expect(partial).toBe(false);
    expect(totals.fundraisers).toBe(4);
    expect(totals.donations).toBe(28);
    expect(totals.byCurrency).toEqual([
      { currency: "KES", raised: 100000, goal: 400000, fundraisers: 4 },
    ]);
  });

  it("leaves out what the public couldn't see, and what never ran", async () => {
    const { ids, add, withStatus, history } = await setup();
    await withStatus("Counted", "ACTIVE");
    await withStatus("Private", "ACTIVE", { isPrivate: true });
    await withStatus("Suspended", "EXPIRED", { isFlagged: true });
    await withStatus("Draft", "DRAFT");
    await withStatus("Pending", "PENDING_REVIEW");
    await withStatus("Cancelled", "CANCELLED");
    await withStatus("Rejected", "REJECTED");
    await add(ids.kijani, "Someone else's");

    const { totals, past, pastCount } = await history();
    expect(totals.fundraisers).toBe(1);
    expect(totals.donations).toBe(10);
    expect(past).toEqual([]);
    expect(pastCount).toBe(0);
  });

  it("keeps shillings and dollars apart", async () => {
    const { withStatus, history } = await setup();
    await withStatus("Shillings", "EXPIRED", { amountRaised: 50000 });
    await withStatus("Shillings 2", "EXPIRED", { amountRaised: 10000 });
    await withStatus("Dollars", "EXPIRED", {
      currency: "USD",
      amountRaised: 300,
      goalAmount: 1000,
    });

    const { totals } = await history();
    expect(totals.byCurrency).toEqual([
      { currency: "KES", raised: 60000, goal: 200000, fundraisers: 2 },
      { currency: "USD", raised: 300, goal: 1000, fundraisers: 1 },
    ]);
  });

  it("lists only finished fundraisers as past ones, newest ended first", async () => {
    const { withStatus, history } = await setup();
    await withStatus("Running", "ACTIVE");
    await withStatus("Paused", "PAUSED");
    const oldest = await withStatus("Oldest", "EXPIRED", {
      closedAt: NOW - 90 * DAY,
    });
    const newest = await withStatus("Newest", "COMPLETED", {
      closedAt: NOW - 5 * DAY,
    });
    const middle = await withStatus("Middle", "EXPIRED", {
      closedAt: NOW - 30 * DAY,
    });

    const { past, pastCount } = await history();
    expect(past.map((f) => f._id)).toEqual([newest, middle, oldest]);
    expect(past.map((f) => f.endedAt)).toEqual([
      NOW - 5 * DAY,
      NOW - 30 * DAY,
      NOW - 90 * DAY,
    ]);
    expect(pastCount).toBe(3);
  });

  it("dates an ended fundraiser by when it closed, then its end date, then its last change", async () => {
    const { withStatus, history } = await setup();
    await withStatus("Closed", "EXPIRED", {
      closedAt: NOW - 3 * DAY,
      endDate: NOW - 9 * DAY,
    });
    await withStatus("Has an end date", "EXPIRED", { endDate: NOW - 20 * DAY });
    await withStatus("Neither", "COMPLETED", { updatedAt: NOW - 40 * DAY });

    const { past } = await history();
    expect(past.map((f) => [f.title, f.endedAt])).toEqual([
      ["Closed", NOW - 3 * DAY],
      ["Has an end date", NOW - 20 * DAY],
      ["Neither", NOW - 40 * DAY],
    ]);
  });

  it("lists at most the latest few, and says how many there are in all", async () => {
    const { withStatus, history } = await setup();
    const total = PUBLIC_PAST_FUNDRAISER_LIMIT + 3;
    for (let i = 0; i < total; i++) {
      await withStatus(`Ended ${i}`, "EXPIRED", {
        closedAt: NOW - (i + 1) * DAY,
      });
    }

    const { past, pastCount, totals } = await history();
    expect(past).toHaveLength(PUBLIC_PAST_FUNDRAISER_LIMIT);
    expect(past[0].title).toBe("Ended 0");
    expect(pastCount).toBe(total);
    // The total still counts all of them, not only the ones listed.
    expect(totals.fundraisers).toBe(total);
  });

  it("gives what a list tile needs and nothing about the people involved", async () => {
    const { withStatus, history } = await setup();
    await withStatus("Ended", "EXPIRED", {
      beneficiaryName: "Amina Hassan",
      organizationName: "Wema Centre",
      location: "Nairobi",
      tagline: "A short line",
    });

    const { past } = await history();
    expect(Object.keys(past[0]).sort()).toEqual(
      [
        "_id",
        "title",
        "tagline",
        "storySnippet",
        "type",
        "currency",
        "goalAmount",
        "amountRaised",
        "donorCount",
        "location",
        "coverImageUrl",
        "endedAt",
      ].sort(),
    );
    expect(JSON.stringify(past)).not.toMatch(/Amina|creatorId|owner@/);
  });

  it("reads only the newest fundraisers when there are very many, and says so", async () => {
    const { t, ids, history } = await setup();
    const extra = 5;
    await t.run(async (ctx) => {
      for (let i = 0; i < PUBLIC_HISTORY_SCAN_LIMIT + extra; i++) {
        await ctx.db.insert("fundraisers", {
          creatorId: ids.owner,
          organizationId: ids.wema,
          beneficiaryType: "ORGANIZATION",
          title: `Fundraiser ${i}`,
          story: "A story that is long enough to be a story, and it goes on.",
          type: "OTHER",
          goalAmount: 1000,
          currency: "KES",
          amountRaised: 100,
          donorCount: 1,
          status: "EXPIRED",
          isPrivate: false,
          isVerified: false,
          createdAt: NOW - 10 * DAY,
          updatedAt: NOW - 10 * DAY,
        });
      }
    });

    const { totals, partial } = await history();
    expect(partial).toBe(true);
    expect(totals.fundraisers).toBe(PUBLIC_HISTORY_SCAN_LIMIT);
    expect(totals.byCurrency[0].raised).toBe(PUBLIC_HISTORY_SCAN_LIMIT * 100);
  });

  it("is not partial at exactly the limit", async () => {
    const { t, ids, history } = await setup();
    await t.run(async (ctx) => {
      for (let i = 0; i < PUBLIC_HISTORY_SCAN_LIMIT; i++) {
        await ctx.db.insert("fundraisers", {
          creatorId: ids.owner,
          organizationId: ids.wema,
          beneficiaryType: "ORGANIZATION",
          title: `Fundraiser ${i}`,
          story: "A story that is long enough to be a story, and it goes on.",
          type: "OTHER",
          goalAmount: 1000,
          currency: "KES",
          amountRaised: 100,
          donorCount: 1,
          status: "ACTIVE",
          isPrivate: false,
          isVerified: false,
          createdAt: NOW - 10 * DAY,
          updatedAt: NOW - 10 * DAY,
        });
      }
    });
    const { totals, partial } = await history();
    expect(partial).toBe(false);
    expect(totals.fundraisers).toBe(PUBLIC_HISTORY_SCAN_LIMIT);
  });

  it("shows nothing for an organization that is suspended or rejected", async () => {
    const { t, ids, withStatus, history } = await setup();
    await withStatus("Ended", "EXPIRED");

    await t.run((ctx) => ctx.db.patch(ids.wema, { isSuspended: true }));
    expect((await history()).totals.fundraisers).toBe(0);
    expect((await history()).past).toEqual([]);

    await t.run((ctx) =>
      ctx.db.patch(ids.wema, {
        isSuspended: false,
        verificationStatus: "REJECTED",
      }),
    );
    expect((await history()).totals.fundraisers).toBe(0);

    await t.run((ctx) =>
      ctx.db.patch(ids.wema, { verificationStatus: "VERIFIED" }),
    );
    expect((await history()).totals.fundraisers).toBe(1);
  });

  it("is the same for someone signed in, so it can't be used to see more", async () => {
    const { t, withStatus, ids } = await setup();
    await withStatus("Private ended", "EXPIRED", { isPrivate: true });
    await withStatus("Public ended", "EXPIRED");
    const signedIn = t.withIdentity({ subject: "auth_owner" });
    const seen = await signedIn.query(
      api.organizations.getOrganizationHistory,
      {
        organizationId: ids.wema,
      },
    );
    expect(seen.totals.fundraisers).toBe(1);
    expect(seen.past.map((f) => f.title)).toEqual(["Public ended"]);
  });
});
