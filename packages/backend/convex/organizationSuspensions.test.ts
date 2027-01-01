/// <reference types="vite/client" />
import { convexTest, type TestConvex } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { api } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { isPubliclyVisible } from "./lib/publicOrganizations";
import {
  DONATIONS_CLOSED_MESSAGE,
  assertAcceptsDonations,
} from "./lib/donationGate";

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
type T = TestConvex<typeof schema>;

const NOW = Date.parse("2026-12-02T09:00:00Z");
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

const REASON = "Its registration number belongs to a different organization.";
const NOTE = "Registration papers checked and they match.";

type Status = Doc<"fundraisers">["status"];

// A verified organization (an owner, an admin and a member) with fundraisers in
// every state, another organization with one fundraiser, an unrelated
// moderator and admin, a moderator who is a member of the first organization,
// and someone with no connection to either.
async function setup() {
  const t = convexTest(schema, modules);

  const ids = await t.run(async (ctx) => {
    const user = (
      authUserId: string,
      displayName: string,
      role: "USER" | "MODERATOR" | "ADMIN" = "USER",
    ) =>
      ctx.db.insert("users", {
        authUserId,
        email: `${authUserId}@example.test`,
        displayName,
        role,
        isPrivate: false,
        isVerified: false,
        createdAt: NOW - 30 * DAY,
        updatedAt: NOW - 30 * DAY,
      });
    const owner = await user("auth_owner", "Olive Owner");
    const orgAdmin = await user("auth_orgadmin", "Ada Admin");
    const member = await user("auth_member", "Mo Member");
    await user("auth_outsider", "Someone Else");
    await user("auth_mod", "Mo Derator", "MODERATOR");
    await user("auth_staffadmin", "Ad Min", "ADMIN");
    const modMember = await user("auth_modmember", "Mod Member", "MODERATOR");
    const owner2 = await user("auth_owner2", "Kim Owner");

    const organization = (name: string, slug: string, createdBy: Id<"users">) =>
      ctx.db.insert("organizations", {
        name,
        slug,
        description: "A children's home in Nairobi.",
        verificationStatus: "VERIFIED",
        createdBy,
        createdAt: NOW - 20 * DAY,
        updatedAt: NOW - 20 * DAY,
      });
    const wema = await organization("Wema Centre", "wema-centre", owner);
    const kijani = await organization("Kijani Trust", "kijani-trust", owner2);

    for (const [organizationId, userId, role] of [
      [wema, owner, "OWNER"],
      [wema, orgAdmin, "ADMIN"],
      [wema, member, "MEMBER"],
      [wema, modMember, "MEMBER"],
      [kijani, owner2, "OWNER"],
    ] as const) {
      await ctx.db.insert("organizationMembers", {
        organizationId,
        userId,
        role,
        joinedAt: NOW - 20 * DAY,
      });
    }

    const fundraiser = (
      organizationId: Id<"organizations">,
      title: string,
      extra: Partial<Doc<"fundraisers">> = {},
    ) =>
      ctx.db.insert("fundraisers", {
        creatorId: owner,
        organizationId,
        beneficiaryType: "ORGANIZATION",
        title,
        story: "A story that is long enough to be a story.",
        type: "COMMUNITY_HARAMBEE",
        goalAmount: 100000,
        currency: "KES",
        amountRaised: 25000,
        donorCount: 12,
        status: "ACTIVE",
        isPrivate: false,
        isVerified: false,
        createdAt: NOW - 10 * DAY,
        updatedAt: NOW - 10 * DAY,
        ...extra,
      });
    const withStatus = (title: string, status: Status) =>
      fundraiser(wema, title, { status });

    return {
      owner,
      modMember,
      wema,
      kijani,
      active: await withStatus("Water", "ACTIVE"),
      second: await withStatus("School fees", "ACTIVE"),
      paused: await withStatus("Paused one", "PAUSED"),
      completed: await withStatus("Done one", "COMPLETED"),
      expired: await withStatus("Ended one", "EXPIRED"),
      privateOne: await fundraiser(wema, "Private one", { isPrivate: true }),
      draft: await withStatus("Draft one", "DRAFT"),
      pending: await withStatus("Pending one", "PENDING_REVIEW"),
      cancelled: await withStatus("Cancelled one", "CANCELLED"),
      rejected: await withStatus("Rejected one", "REJECTED"),
      other: await fundraiser(kijani, "Kijani water"),
    };
  });

  return {
    t,
    ids,
    owner: t.withIdentity({ subject: "auth_owner" }),
    orgAdmin: t.withIdentity({ subject: "auth_orgadmin" }),
    member: t.withIdentity({ subject: "auth_member" }),
    outsider: t.withIdentity({ subject: "auth_outsider" }),
    mod: t.withIdentity({ subject: "auth_mod" }),
    staffAdmin: t.withIdentity({ subject: "auth_staffadmin" }),
    modMember: t.withIdentity({ subject: "auth_modmember" }),
    owner2: t.withIdentity({ subject: "auth_owner2" }),
    signedOut: t,
  };
}
type S = Awaited<ReturnType<typeof setup>>;
type Client = S["mod"];

const suspendOrg = (
  who: Client,
  organizationId: Id<"organizations">,
  includeFundraisers = false,
  reason = REASON,
) =>
  who.mutation(api.organizationSuspensions.suspend, {
    organizationId,
    reason,
    includeFundraisers,
  });

const liftOrg = (
  who: Client,
  organizationId: Id<"organizations">,
  note = NOTE,
) => who.mutation(api.organizationSuspensions.lift, { organizationId, note });

const fundraiserDoc = (t: T, id: Id<"fundraisers">) =>
  t.run((ctx) => ctx.db.get(id));
const orgDoc = (t: T, id: Id<"organizations">) =>
  t.run((ctx) => ctx.db.get(id));
const holds = (t: T) =>
  t.run((ctx) => ctx.db.query("fundraiserPayoutHolds").collect());
const audit = async (t: T, action: Doc<"adminAuditLog">["action"]) =>
  (await t.run((ctx) => ctx.db.query("adminAuditLog").collect())).filter(
    (row) => row.action === action,
  );
const suspensionsOf = (t: T, id: Id<"organizations">) =>
  t.run((ctx) =>
    ctx.db
      .query("organizationSuspensions")
      .withIndex("by_organizationId_and_status", (q) =>
        q.eq("organizationId", id),
      )
      .collect(),
  );

/** Everything the public can ask about the organization, in one place. */
async function whatThePublicSees(
  s: S,
  who: Client | S["signedOut"] = s.signedOut,
) {
  const page = await who.query(api.organizations.getPublicOrganization, {
    slug: "wema-centre",
  });
  const list = await who.query(api.organizations.listOrganizations, {});
  const fundraisers = await who.query(
    api.organizations.listOrganizationFundraisers,
    { organizationId: s.ids.wema },
  );
  const sitemap = await who.query(api.sitemap.organizationPage, {
    paginationOpts: { numItems: 50, cursor: null },
  });
  return {
    page,
    inList: list.some((org: { name: string }) => org.name === "Wema Centre"),
    otherInList: list.some(
      (org: { name: string }) => org.name === "Kijani Trust",
    ),
    fundraisers,
    inSitemap: sitemap.page.some((org) => org.slug === "wema-centre"),
    otherInSitemap: sitemap.page.some((org) => org.slug === "kijani-trust"),
  };
}

describe("what the public sees of a suspended organization", () => {
  it("shows an organization that isn't suspended", async () => {
    const s = await setup();
    const seen = await whatThePublicSees(s);
    expect(seen.page?.name).toBe("Wema Centre");
    expect(seen.inList).toBe(true);
    expect(seen.inSitemap).toBe(true);
    expect(seen.fundraisers.length).toBeGreaterThan(0);
  });

  it("hides the page, the lists, the sitemap and its fundraiser list", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema);
    const seen = await whatThePublicSees(s);
    expect(seen.page).toBeNull();
    expect(seen.inList).toBe(false);
    expect(seen.inSitemap).toBe(false);
    expect(seen.fundraisers).toEqual([]);
  });

  it("hides it from signed-in people too, its own team included", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema);
    for (const who of [s.owner, s.member, s.outsider]) {
      const seen = await whatThePublicSees(s, who);
      expect(seen.page).toBeNull();
      expect(seen.inList).toBe(false);
    }
  });

  it("leaves other organizations alone", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema);
    const seen = await whatThePublicSees(s);
    expect(seen.otherInList).toBe(true);
    expect(seen.otherInSitemap).toBe(true);
  });

  it("doesn't change its verification", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema);
    expect((await orgDoc(s.t, s.ids.wema))?.verificationStatus).toBe(
      "VERIFIED",
    );
  });

  it("is the single rule for what is public", () => {
    const org = (extra: Partial<Doc<"organizations">>) =>
      ({ verificationStatus: "VERIFIED", ...extra }) as Doc<"organizations">;
    expect(isPubliclyVisible(org({}))).toBe(true);
    expect(isPubliclyVisible(org({ isSuspended: false }))).toBe(true);
    expect(isPubliclyVisible(org({ isSuspended: true }))).toBe(false);
    expect(isPubliclyVisible(org({ verificationStatus: "REJECTED" }))).toBe(
      false,
    );
    expect(
      isPubliclyVisible(org({ verificationStatus: "PENDING_REVIEW" })),
    ).toBe(true);
  });

  it("can't be reported while it is down", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema);
    await expect(
      s.outsider.mutation(api.organizationReports.report, {
        organizationId: s.ids.wema,
        reason: "NOT_REAL",
      }),
    ).rejects.toThrow("Organization not found.");
  });

  it("comes back exactly as it was once lifted", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema);
    await liftOrg(s.mod, s.ids.wema);
    const seen = await whatThePublicSees(s);
    expect(seen.page?.name).toBe("Wema Centre");
    expect(seen.inList).toBe(true);
    expect(seen.inSitemap).toBe(true);
    expect((await orgDoc(s.t, s.ids.wema))?.isSuspended).toBe(false);
  });
});

describe("starting fundraisers under a suspended organization", () => {
  const args = (organizationId: Id<"organizations">) => ({
    title: "Water for Kajiado",
    story: "A story that is long enough to be a story, and then some more.",
    type: "OTHER",
    beneficiaryType: "ORGANIZATION",
    organizationId,
    goalAmount: 50000,
    currency: "KES",
    endDate: NOW + 30 * DAY,
    acceptedLegal: true,
  });

  it("is refused, with a reason it can act on", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema);
    await expect(
      s.owner.mutation(api.fundraiser.createFundraiser, args(s.ids.wema)),
    ).rejects.toThrow(/suspended/);
  });

  it("works for an organization that isn't suspended, and once it is lifted", async () => {
    const s = await setup();
    await expect(
      s.owner.mutation(api.fundraiser.createFundraiser, args(s.ids.wema)),
    ).resolves.toBeTruthy();
    await suspendOrg(s.mod, s.ids.wema);
    await liftOrg(s.mod, s.ids.wema);
    await expect(
      s.owner.mutation(api.fundraiser.createFundraiser, args(s.ids.wema)),
    ).resolves.toBeTruthy();
  });

  it("keeps it out of the picker for new fundraisers", async () => {
    const s = await setup();
    const names = async () =>
      (await s.owner.query(api.organizations.listMyOrganizations, {})).map(
        (org) => org.name,
      );
    expect(await names()).toContain("Wema Centre");
    await suspendOrg(s.mod, s.ids.wema);
    expect(await names()).not.toContain("Wema Centre");
  });
});

describe("suspend", () => {
  it("is for staff only", async () => {
    const s = await setup();
    for (const who of [s.owner, s.orgAdmin, s.member, s.outsider]) {
      await expect(suspendOrg(who, s.ids.wema)).rejects.toThrow();
    }
    await expect(
      suspendOrg(s.signedOut as unknown as Client, s.ids.wema),
    ).rejects.toThrow();
    expect((await orgDoc(s.t, s.ids.wema))?.isSuspended).toBeUndefined();
    expect(await suspensionsOf(s.t, s.ids.wema)).toHaveLength(0);
  });

  it.each([
    ["a moderator", "mod"],
    ["an admin", "staffAdmin"],
  ] as const)("works for %s", async (_label, who) => {
    const s = await setup();
    await expect(suspendOrg(s[who], s.ids.wema)).resolves.toEqual({
      fundraisersSuspended: 0,
    });
    expect((await orgDoc(s.t, s.ids.wema))?.isSuspended).toBe(true);
  });

  it("is refused for staff who belong to the organization", async () => {
    const s = await setup();
    await expect(suspendOrg(s.modMember, s.ids.wema)).rejects.toThrow(
      "You can't decide on an organization you belong to.",
    );
    expect((await orgDoc(s.t, s.ids.wema))?.isSuspended).toBeUndefined();
  });

  it("is refused for staff who created it, even with no membership row", async () => {
    const s = await setup();
    const org = await s.t.run(async (ctx) => {
      const mod = await ctx.db
        .query("users")
        .withIndex("by_authUserId", (q) => q.eq("authUserId", "auth_mod"))
        .unique();
      return ctx.db.insert("organizations", {
        name: "Mod's Own",
        slug: "mods-own",
        verificationStatus: "VERIFIED",
        createdBy: mod!._id,
        createdAt: NOW,
        updatedAt: NOW,
      });
    });
    await expect(suspendOrg(s.mod, org)).rejects.toThrow(
      "You can't decide on an organization you belong to.",
    );
  });

  it("refuses one that is already suspended", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema);
    await expect(suspendOrg(s.staffAdmin, s.ids.wema)).rejects.toThrow(
      "This organization is already suspended.",
    );
    expect(await suspensionsOf(s.t, s.ids.wema)).toHaveLength(1);
  });

  it("refuses an organization that doesn't exist", async () => {
    const s = await setup();
    const gone = await s.t.run(async (ctx) => {
      const id = await ctx.db.insert("organizations", {
        name: "Temp",
        slug: "temp",
        verificationStatus: "VERIFIED",
        createdBy: s.ids.owner,
        createdAt: NOW,
        updatedAt: NOW,
      });
      await ctx.db.delete(id);
      return id;
    });
    await expect(suspendOrg(s.mod, gone)).rejects.toThrow(
      "Organization not found.",
    );
  });

  it("needs a reason of at least 10 characters, and trims it", async () => {
    const s = await setup();
    for (const reason of ["", "   ", "too short"]) {
      await expect(
        suspendOrg(s.mod, s.ids.wema, false, reason),
      ).rejects.toThrow(/at least 10 characters/);
    }
    await expect(
      suspendOrg(s.mod, s.ids.wema, false, "x".repeat(1001)),
    ).rejects.toThrow(/under 1000 characters/);
    expect(await suspensionsOf(s.t, s.ids.wema)).toHaveLength(0);

    await suspendOrg(s.mod, s.ids.wema, false, `  ${REASON}  `);
    const [row] = await suspensionsOf(s.t, s.ids.wema);
    expect(row).toMatchObject({
      status: "ACTIVE",
      reason: REASON,
      includedFundraisers: false,
    });
    expect(row.placedAt).toBeGreaterThanOrEqual(NOW);
    expect(row.placedAt).toBeLessThan(NOW + HOUR);
  });

  it("without its fundraisers, touches none of them", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema, false);
    for (const id of [s.ids.active, s.ids.paused, s.ids.completed]) {
      expect((await fundraiserDoc(s.t, id))?.isFlagged).toBeUndefined();
    }
    expect(await holds(s.t)).toHaveLength(0);
    expect(await audit(s.t, "FUNDRAISER_SUSPENDED")).toHaveLength(0);
  });

  describe("with its fundraisers", () => {
    it("takes down the ones that are or were open, and no others", async () => {
      const s = await setup();
      const result = await suspendOrg(s.mod, s.ids.wema, true);
      const down = [
        s.ids.active,
        s.ids.second,
        s.ids.paused,
        s.ids.completed,
        s.ids.expired,
        s.ids.privateOne,
      ];
      expect(result).toEqual({ fundraisersSuspended: down.length });
      for (const id of down) {
        expect((await fundraiserDoc(s.t, id))?.isFlagged).toBe(true);
      }
      for (const id of [
        s.ids.draft,
        s.ids.pending,
        s.ids.cancelled,
        s.ids.rejected,
        s.ids.other,
      ]) {
        expect((await fundraiserDoc(s.t, id))?.isFlagged).toBeUndefined();
      }
    });

    it("tells their organizers why, and points each back to the suspension", async () => {
      const s = await setup();
      await suspendOrg(s.mod, s.ids.wema, true);
      const [suspension] = await suspensionsOf(s.t, s.ids.wema);
      expect(suspension.includedFundraisers).toBe(true);

      const records = await s.t.run((ctx) =>
        ctx.db
          .query("fundraiserSuspensions")
          .withIndex("by_organizationSuspensionId_and_status", (q) =>
            q.eq("organizationSuspensionId", suspension._id),
          )
          .collect(),
      );
      expect(records).toHaveLength(6);
      for (const record of records) {
        expect(record.status).toBe("ACTIVE");
        expect(record.reason).toBe(
          `The organization it belongs to was suspended: ${REASON}`,
        );
      }

      const seenByOrganizer = await s.owner.query(
        api.fundraiserReports.mySuspension,
        { fundraiserId: s.ids.active },
      );
      expect(seenByOrganizer?.reason).toContain(
        "The organization it belongs to",
      );
    });

    it("stops donations to them", async () => {
      const s = await setup();
      await suspendOrg(s.mod, s.ids.wema, true);
      await expect(
        s.t.run((ctx) => assertAcceptsDonations(ctx, s.ids.active)),
      ).rejects.toThrow(DONATIONS_CLOSED_MESSAGE);
      // Another organization's fundraiser still takes them.
      await s.t.run((ctx) => assertAcceptsDonations(ctx, s.ids.other));
    });

    it("holds their payouts", async () => {
      const s = await setup();
      await suspendOrg(s.mod, s.ids.wema, true);
      const rows = await holds(s.t);
      expect(rows).toHaveLength(6);
      expect(rows.every((row) => row.status === "ACTIVE")).toBe(true);
      expect(rows.map((row) => row.fundraiserId).sort()).toEqual(
        [
          s.ids.active,
          s.ids.second,
          s.ids.paused,
          s.ids.completed,
          s.ids.expired,
          s.ids.privateOne,
        ].sort(),
      );
      expect(rows[0].reason).toContain("Fundraiser suspended:");
    });

    it("doesn't hold twice when payouts are held already", async () => {
      const s = await setup();
      await s.t.run(async (ctx) => {
        const staff = await ctx.db
          .query("users")
          .withIndex("by_authUserId", (q) => q.eq("authUserId", "auth_mod"))
          .unique();
        await ctx.db.insert("fundraiserPayoutHolds", {
          fundraiserId: s.ids.active,
          status: "ACTIVE",
          reason: "Already looking at the payouts.",
          placedBy: staff!._id,
          placedAt: NOW - DAY,
        });
      });
      await suspendOrg(s.mod, s.ids.wema, true);
      const forActive = (await holds(s.t)).filter(
        (row) => row.fundraiserId === s.ids.active,
      );
      expect(forActive).toHaveLength(1);
      expect(forActive[0].reason).toBe("Already looking at the payouts.");
    });

    it("leaves a fundraiser staff had suspended on its own as it was", async () => {
      const s = await setup();
      await s.mod.mutation(api.fundraiserReports.suspend, {
        fundraiserId: s.ids.paused,
        reason: "Photos taken from another family's appeal.",
        holdPayouts: false,
      });
      const result = await suspendOrg(s.mod, s.ids.wema, true);
      expect(result.fundraisersSuspended).toBe(5);

      const mine = await s.t.run((ctx) =>
        ctx.db
          .query("fundraiserSuspensions")
          .withIndex("by_fundraiserId_and_status", (q) =>
            q.eq("fundraiserId", s.ids.paused).eq("status", "ACTIVE"),
          )
          .collect(),
      );
      expect(mine).toHaveLength(1);
      expect(mine[0].reason).toBe("Photos taken from another family's appeal.");
      expect(mine[0].organizationSuspensionId).toBeUndefined();
    });

    it("writes each fundraiser in the audit log as well as the organization", async () => {
      const s = await setup();
      await suspendOrg(s.mod, s.ids.wema, true);
      expect(await audit(s.t, "FUNDRAISER_SUSPENDED")).toHaveLength(6);
      expect(await audit(s.t, "PAYOUT_HOLD_PLACED")).toHaveLength(6);
      expect(await audit(s.t, "ORGANIZATION_SUSPENDED")).toHaveLength(1);
    });

    it("refuses an organization with too many fundraisers, and changes nothing", async () => {
      const s = await setup();
      await s.t.run(async (ctx) => {
        for (let i = 0; i < 200; i++) {
          await ctx.db.insert("fundraisers", {
            creatorId: s.ids.owner,
            organizationId: s.ids.wema,
            beneficiaryType: "ORGANIZATION",
            title: `Extra ${i}`,
            story: "A story that is long enough to be a story.",
            type: "OTHER",
            goalAmount: 1000,
            currency: "KES",
            amountRaised: 0,
            donorCount: 0,
            status: "ACTIVE",
            isPrivate: false,
            isVerified: false,
            createdAt: NOW,
            updatedAt: NOW,
          });
        }
      });
      await expect(suspendOrg(s.mod, s.ids.wema, true)).rejects.toThrow(
        /too many to suspend in one go/,
      );
      expect((await orgDoc(s.t, s.ids.wema))?.isSuspended).toBeUndefined();
      expect(await suspensionsOf(s.t, s.ids.wema)).toHaveLength(0);
      expect(
        (await fundraiserDoc(s.t, s.ids.active))?.isFlagged,
      ).toBeUndefined();

      // It can still be suspended without them.
      await expect(suspendOrg(s.mod, s.ids.wema, false)).resolves.toBeTruthy();
    });
  });

  it("closes the reports waiting on it as handled, and leaves closed ones alone", async () => {
    const s = await setup();
    await s.outsider.mutation(api.organizationReports.report, {
      organizationId: s.ids.wema,
      reason: "NOT_REAL",
    });
    await suspendOrg(s.mod, s.ids.wema);
    const reports = await s.t.run((ctx) =>
      ctx.db.query("organizationReports").collect(),
    );
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({
      status: "ACTIONED",
      resolutionNote: "The organization was suspended.",
    });
    expect(reports[0].resolvedBy).toBeDefined();
  });

  it("writes it in the audit log with the reason", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema);
    const [row] = await audit(s.t, "ORGANIZATION_SUSPENDED");
    expect(row).toMatchObject({
      organizationId: s.ids.wema,
      note: REASON,
      statusBefore: "NOT_SUSPENDED",
      statusAfter: "SUSPENDED",
    });
  });
});

describe("lift", () => {
  it("is for staff only", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema);
    for (const who of [s.owner, s.orgAdmin, s.outsider]) {
      await expect(liftOrg(who, s.ids.wema)).rejects.toThrow();
    }
    expect((await orgDoc(s.t, s.ids.wema))?.isSuspended).toBe(true);
  });

  it("is refused for staff who belong to the organization", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema);
    await expect(liftOrg(s.modMember, s.ids.wema)).rejects.toThrow(
      "You can't decide on an organization you belong to.",
    );
    expect((await orgDoc(s.t, s.ids.wema))?.isSuspended).toBe(true);
  });

  it("refuses one that isn't suspended", async () => {
    const s = await setup();
    await expect(liftOrg(s.mod, s.ids.wema)).rejects.toThrow(
      "This organization isn't suspended.",
    );
  });

  it("needs a note of at least 10 characters", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema);
    for (const note of ["", "   ", "too short"]) {
      await expect(liftOrg(s.mod, s.ids.wema, note)).rejects.toThrow(
        /at least 10 characters/,
      );
    }
    expect((await orgDoc(s.t, s.ids.wema))?.isSuspended).toBe(true);
  });

  it("closes the suspension and records who lifted it, when and why", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema);
    vi.setSystemTime(NOW + 2 * DAY);
    await liftOrg(s.staffAdmin, s.ids.wema, `  ${NOTE}  `);
    const [row] = await suspensionsOf(s.t, s.ids.wema);
    expect(row).toMatchObject({
      status: "LIFTED",
      liftNote: NOTE,
      liftedAt: NOW + 2 * DAY,
    });
    expect(row.liftedBy).toBeDefined();
    const [log] = await audit(s.t, "ORGANIZATION_REINSTATED");
    expect(log).toMatchObject({
      organizationId: s.ids.wema,
      note: NOTE,
      statusBefore: "SUSPENDED",
      statusAfter: "NOT_SUSPENDED",
    });
  });

  it("puts back the fundraisers it took down, and says how many payouts are still held", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema, true);
    const result = await liftOrg(s.mod, s.ids.wema);
    expect(result).toEqual({ fundraisersReinstated: 6, payoutsStillOnHold: 6 });
    for (const id of [s.ids.active, s.ids.paused, s.ids.privateOne]) {
      expect((await fundraiserDoc(s.t, id))?.isFlagged).toBe(false);
    }
    expect(await audit(s.t, "FUNDRAISER_REINSTATED")).toHaveLength(6);
    // Releasing payouts is an admin's decision: the holds stay.
    expect((await holds(s.t)).every((row) => row.status === "ACTIVE")).toBe(
      true,
    );
  });

  it("leaves a fundraiser suspended that staff had suspended on its own", async () => {
    const s = await setup();
    await s.mod.mutation(api.fundraiserReports.suspend, {
      fundraiserId: s.ids.paused,
      reason: "Photos taken from another family's appeal.",
      holdPayouts: false,
    });
    await suspendOrg(s.mod, s.ids.wema, true);
    const result = await liftOrg(s.mod, s.ids.wema);
    expect(result.fundraisersReinstated).toBe(5);
    expect((await fundraiserDoc(s.t, s.ids.paused))?.isFlagged).toBe(true);
    expect((await fundraiserDoc(s.t, s.ids.active))?.isFlagged).toBe(false);
  });

  it("doesn't touch fundraisers when it took none down", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema, false);
    await s.mod.mutation(api.fundraiserReports.suspend, {
      fundraiserId: s.ids.active,
      reason: "Photos taken from another family's appeal.",
      holdPayouts: true,
    });
    const result = await liftOrg(s.mod, s.ids.wema);
    expect(result).toEqual({ fundraisersReinstated: 0, payoutsStillOnHold: 0 });
    expect((await fundraiserDoc(s.t, s.ids.active))?.isFlagged).toBe(true);
  });

  it("leaves nothing active when a fundraiser it took down is gone", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema, true);
    await s.t.run((ctx) => ctx.db.delete(s.ids.second));
    const result = await liftOrg(s.mod, s.ids.wema);
    expect(result.fundraisersReinstated).toBe(5);
    const stillActive = await s.t.run((ctx) =>
      ctx.db
        .query("fundraiserSuspensions")
        .withIndex("by_status_and_placedAt", (q) => q.eq("status", "ACTIVE"))
        .collect(),
    );
    expect(stillActive).toHaveLength(0);
  });

  it("doesn't count a fundraiser that was put back already", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema, true);
    // Put back by hand, leaving its suspension record behind.
    await s.t.run((ctx) => ctx.db.patch(s.ids.second, { isFlagged: false }));
    const result = await liftOrg(s.mod, s.ids.wema);
    expect(result.fundraisersReinstated).toBe(5);
    expect(await audit(s.t, "FUNDRAISER_REINSTATED")).toHaveLength(5);
    const stillActive = await s.t.run((ctx) =>
      ctx.db
        .query("fundraiserSuspensions")
        .withIndex("by_status_and_placedAt", (q) => q.eq("status", "ACTIVE"))
        .collect(),
    );
    expect(stillActive).toHaveLength(0);
  });

  it("tells each fundraiser's records that its organization's suspension was lifted, and why", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema, true);
    await liftOrg(s.mod, s.ids.wema);
    const expected = `Its organization's suspension was lifted: ${NOTE}`;
    const rows = await audit(s.t, "FUNDRAISER_REINSTATED");
    expect(rows).toHaveLength(6);
    expect(rows.every((row) => row.note === expected)).toBe(true);
    const records = await s.t.run((ctx) =>
      ctx.db
        .query("fundraiserSuspensions")
        .withIndex("by_status_and_placedAt", (q) => q.eq("status", "LIFTED"))
        .collect(),
    );
    expect(records).toHaveLength(6);
    expect(records.every((record) => record.liftNote === expected)).toBe(true);
  });

  it("can be suspended again, and keeps the first one as history", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema, true);
    await liftOrg(s.mod, s.ids.wema);
    await suspendOrg(s.mod, s.ids.wema, false, "A second, different concern.");
    const rows = await suspensionsOf(s.t, s.ids.wema);
    expect(rows.map((row) => row.status).sort()).toEqual(["ACTIVE", "LIFTED"]);
    // Lifting the second doesn't put back anything from the first.
    const result = await liftOrg(s.mod, s.ids.wema);
    expect(result.fundraisersReinstated).toBe(0);
  });
});

describe("listSuspended", () => {
  it("is quietly empty for everyone but staff", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema);
    for (const who of [s.owner, s.outsider, s.signedOut]) {
      expect(
        await who.query(api.organizationSuspensions.listSuspended, {}),
      ).toEqual([]);
    }
  });

  it("lists suspended organizations, the longest-suspended first, and not lifted ones", async () => {
    const s = await setup();
    await suspendOrg(
      s.mod,
      s.ids.kijani,
      false,
      "Pretends to be another trust.",
    );
    vi.setSystemTime(NOW + DAY);
    await suspendOrg(s.mod, s.ids.wema, true);
    const rows = await s.staffAdmin.query(
      api.organizationSuspensions.listSuspended,
      {},
    );
    expect(rows.map((row) => row.name)).toEqual([
      "Kijani Trust",
      "Wema Centre",
    ]);
    expect(rows[1]).toMatchObject({
      organizationId: s.ids.wema,
      verificationStatus: "VERIFIED",
      ownerName: "Olive Owner",
      reason: REASON,
      placedByName: "Mo Derator",
      includedFundraisers: true,
      fundraisersSuspended: 6,
    });
    expect(rows[0].includedFundraisers).toBe(false);
    expect(rows[0].fundraisersSuspended).toBe(0);

    await liftOrg(s.mod, s.ids.kijani);
    const after = await s.mod.query(
      api.organizationSuspensions.listSuspended,
      {},
    );
    expect(after.map((row) => row.name)).toEqual(["Wema Centre"]);
  });
});

describe("listSuspended with an organization that is gone", () => {
  it("skips it instead of failing", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.kijani, false, "Pretends to be a trust.");
    await suspendOrg(s.mod, s.ids.wema);
    await s.t.run((ctx) => ctx.db.delete(s.ids.kijani));
    const rows = await s.mod.query(
      api.organizationSuspensions.listSuspended,
      {},
    );
    expect(rows.map((row) => row.name)).toEqual(["Wema Centre"]);
  });
});

describe("getForStaff", () => {
  const view = (who: Client | S["signedOut"], id: string) =>
    who.query(api.organizationSuspensions.getForStaff, { organizationId: id });

  it("is null for everyone but staff", async () => {
    const s = await setup();
    for (const who of [s.owner, s.outsider, s.signedOut]) {
      expect(await view(who, s.ids.wema)).toBeNull();
    }
  });

  it("is null for an address that isn't an organization", async () => {
    const s = await setup();
    expect(await view(s.mod, "not-an-id")).toBeNull();
    expect(await view(s.mod, s.ids.active)).toBeNull();
  });

  it("is null for an organization that has been deleted", async () => {
    const s = await setup();
    await s.t.run((ctx) => ctx.db.delete(s.ids.kijani));
    expect(await view(s.mod, s.ids.kijani)).toBeNull();
  });

  it("counts nothing to take down once it is suspended", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema, false);
    expect(await view(s.mod, s.ids.wema)).toMatchObject({
      fundraisersAtStake: 0,
      tooManyFundraisers: false,
    });
  });

  it("says what suspending would take down, before anything is suspended", async () => {
    const s = await setup();
    const data = await view(s.mod, s.ids.wema);
    expect(data).toMatchObject({
      canDecide: true,
      current: null,
      earlier: [],
      fundraisersAtStake: 6,
      tooManyFundraisers: false,
    });
  });

  it("doesn't count a fundraiser that is suspended already", async () => {
    const s = await setup();
    await s.mod.mutation(api.fundraiserReports.suspend, {
      fundraiserId: s.ids.active,
      reason: "Photos taken from another family's appeal.",
      holdPayouts: false,
    });
    expect((await view(s.mod, s.ids.wema))?.fundraisersAtStake).toBe(5);
  });

  it("says canDecide is false for staff who belong to the organization", async () => {
    const s = await setup();
    expect((await view(s.modMember, s.ids.wema))?.canDecide).toBe(false);
    expect((await view(s.mod, s.ids.wema))?.canDecide).toBe(true);
  });

  it("describes the suspension that is on", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema, true);
    const data = await view(s.staffAdmin, s.ids.wema);
    expect(data?.current).toEqual({
      reason: REASON,
      placedAt: NOW,
      placedByName: "Mo Derator",
      includedFundraisers: true,
      fundraisersSuspended: 6,
    });
    expect(data?.fundraisersAtStake).toBe(0);
  });

  it("lists earlier suspensions, the latest first, with who lifted them", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema, false, "The first concern, long ago.");
    vi.setSystemTime(NOW + DAY);
    await liftOrg(s.staffAdmin, s.ids.wema, "First concern was a mix-up.");
    vi.setSystemTime(NOW + 2 * DAY);
    await suspendOrg(s.mod, s.ids.wema, false, "The second concern, later on.");
    vi.setSystemTime(NOW + 3 * DAY);
    await liftOrg(s.staffAdmin, s.ids.wema, "Second one was resolved too.");

    const data = await view(s.mod, s.ids.wema);
    expect(data?.current).toBeNull();
    expect(data?.earlier.map((row) => row.reason)).toEqual([
      "The second concern, later on.",
      "The first concern, long ago.",
    ]);
    expect(data?.earlier[0]).toMatchObject({
      liftedByName: "Ad Min",
      liftNote: "Second one was resolved too.",
      liftedAt: NOW + 3 * DAY,
    });
  });

  it("still reads as suspended when it was flagged without a record", async () => {
    const s = await setup();
    await s.t.run((ctx) => ctx.db.patch(s.ids.wema, { isSuspended: true }));
    const data = await view(s.mod, s.ids.wema);
    expect(data?.current).toMatchObject({ reason: null, placedAt: null });
    // And staff can put it back.
    await expect(liftOrg(s.mod, s.ids.wema)).resolves.toBeTruthy();
    expect((await orgDoc(s.t, s.ids.wema))?.isSuspended).toBe(false);
  });
});

describe("mySuspension", () => {
  const mine = (who: Client | S["signedOut"], id: Id<"organizations">) =>
    who.query(api.organizationSuspensions.mySuspension, { organizationId: id });

  it("is null when the organization isn't suspended", async () => {
    const s = await setup();
    expect(await mine(s.owner, s.ids.wema)).toBeNull();
  });

  it.each(["owner", "orgAdmin", "member", "mod", "staffAdmin"] as const)(
    "gives the reason to %s",
    async (who) => {
      const s = await setup();
      await suspendOrg(s.mod, s.ids.wema, true);
      expect(await mine(s[who], s.ids.wema)).toEqual({
        reason: REASON,
        placedAt: NOW,
        includedFundraisers: true,
      });
    },
  );

  it("gives nothing to anyone else", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema);
    for (const who of [s.outsider, s.owner2, s.signedOut]) {
      expect(await mine(who, s.ids.wema)).toBeNull();
    }
  });

  it("is null again once it is lifted", async () => {
    const s = await setup();
    await suspendOrg(s.mod, s.ids.wema);
    await liftOrg(s.mod, s.ids.wema);
    expect(await mine(s.owner, s.ids.wema)).toBeNull();
  });
});
