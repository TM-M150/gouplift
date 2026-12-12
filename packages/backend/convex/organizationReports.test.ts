/// <reference types="vite/client" />
import { convexTest, type TestConvex } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  MAX_ORGANIZATION_REPORTS_PER_DAY,
  MAX_REPORT_DETAILS_LENGTH,
  MIN_HANDLED_NOTE_LENGTH,
  MIN_OTHER_DETAILS_LENGTH,
  ORGANIZATION_REPORT_REASON_LABELS,
  ORGANIZATION_REPORT_REASONS,
  ORGANIZATION_REPORT_WINDOW_MS,
  type OrganizationReportReason,
} from "@gouplift/shared/organization-reports";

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

const NOW = Date.parse("2026-12-01T09:00:00Z");
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

const NOTE = "Cleared the website and told the owner why.";

// A verified organization with an owner, an admin and a member; three people
// who can report it; an unrelated moderator and admin; a moderator who is a
// member of it; a pending and a rejected organization; and one that a
// moderator created (with no membership row, as an older one might be).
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
    const admin = await user("auth_admin", "Ada Admin");
    const member = await user("auth_member", "Mo Member");
    await user("auth_alice", "Alice Wanjiru");
    await user("auth_bob", "Bob Otieno");
    await user("auth_carol", "Carol Achieng");
    await user("auth_stranger", "Someone Else");
    const mod = await user("auth_mod", "Mo Derator", "MODERATOR");
    await user("auth_staffadmin", "Ad Min", "ADMIN");
    const modMember = await user("auth_modmember", "Mod Member", "MODERATOR");

    const organization = (
      name: string,
      slug: string,
      createdBy: Id<"users">,
      status: "VERIFIED" | "PENDING_REVIEW" | "REJECTED" | "UNVERIFIED",
    ) =>
      ctx.db.insert("organizations", {
        name,
        slug,
        description: "A children's home in Nairobi.",
        website: "https://wemacentre.org/",
        verificationStatus: status,
        createdBy,
        createdAt: NOW - 20 * DAY,
        updatedAt: NOW - 20 * DAY,
      });

    const wema = await organization(
      "Wema Centre",
      "wema-centre",
      owner,
      "VERIFIED",
    );
    for (const [userId, role] of [
      [owner, "OWNER"],
      [admin, "ADMIN"],
      [member, "MEMBER"],
      [modMember, "MEMBER"],
    ] as const) {
      await ctx.db.insert("organizationMembers", {
        organizationId: wema,
        userId,
        role,
        joinedAt: NOW - 20 * DAY,
      });
    }

    return {
      owner,
      mod,
      wema,
      second: await organization(
        "Kijani Trust",
        "kijani-trust",
        owner,
        "VERIFIED",
      ),
      pending: await organization(
        "Newcomers",
        "newcomers",
        owner,
        "PENDING_REVIEW",
      ),
      unverified: await organization("Fresh", "fresh", owner, "UNVERIFIED"),
      rejected: await organization(
        "Turned Away",
        "turned-away",
        owner,
        "REJECTED",
      ),
      modsOwn: await organization("Mod's Own", "mods-own", mod, "VERIFIED"),
    };
  });

  return {
    t,
    ids,
    owner: t.withIdentity({ subject: "auth_owner" }),
    orgAdmin: t.withIdentity({ subject: "auth_admin" }),
    member: t.withIdentity({ subject: "auth_member" }),
    alice: t.withIdentity({ subject: "auth_alice" }),
    bob: t.withIdentity({ subject: "auth_bob" }),
    carol: t.withIdentity({ subject: "auth_carol" }),
    stranger: t.withIdentity({ subject: "auth_stranger" }),
    mod: t.withIdentity({ subject: "auth_mod" }),
    staffAdmin: t.withIdentity({ subject: "auth_staffadmin" }),
    modMember: t.withIdentity({ subject: "auth_modmember" }),
  };
}
type S = Awaited<ReturnType<typeof setup>>;
type Client = S["alice"];

const reportOf = (
  who: Client,
  organizationId: Id<"organizations">,
  reason: OrganizationReportReason = "NOT_REAL",
  details?: string,
) =>
  who.mutation(api.organizationReports.report, {
    organizationId,
    reason,
    details,
  });

const dismiss = (
  who: Client,
  organizationId: Id<"organizations">,
  note?: string,
) =>
  who.mutation(api.organizationReports.dismissReports, {
    organizationId,
    note,
  });

const handled = (
  who: Client,
  organizationId: Id<"organizations">,
  note = NOTE,
) =>
  who.mutation(api.organizationReports.markHandled, { organizationId, note });

const forStaff = (who: Client, id: string) =>
  who.query(api.organizationReports.getForStaff, { organizationId: id });

const queue = (who: Client) =>
  who.query(api.organizationReports.listReported, {});

const reportRows = (t: T, organizationId?: Id<"organizations">) =>
  t.run(async (ctx) => {
    const rows = await ctx.db.query("organizationReports").collect();
    return organizationId
      ? rows.filter((row) => row.organizationId === organizationId)
      : rows;
  });

const auditRows = (t: T) =>
  t.run(async (ctx) =>
    (await ctx.db.query("adminAuditLog").collect()).filter((row) =>
      row.action.startsWith("ORGANIZATION_REPORTS_"),
    ),
  );

const orgDoc = (t: T, id: Id<"organizations">) =>
  t.run((ctx) => ctx.db.get(id));

/** Several people report the same organization. */
async function reportedBy(who: Client[], id: Id<"organizations">) {
  for (const person of who) await reportOf(person, id);
}

/** Organizations that each already have one open report, made by someone else. */
async function insertReported(s: S, count: number) {
  await s.t.run(async (ctx) => {
    const reporter = (await ctx.db.query("users").first())!._id;
    for (let i = 0; i < count; i++) {
      const organizationId = await ctx.db.insert("organizations", {
        name: `Organization ${i}`,
        slug: `organization-${i}`,
        verificationStatus: "VERIFIED",
        createdBy: s.ids.owner,
        createdAt: NOW,
        updatedAt: NOW,
      });
      await ctx.db.insert("organizationReports", {
        organizationId,
        reporterUserId: reporter,
        reason: "NOT_REAL",
        status: "OPEN",
        createdAt: NOW + i,
      });
    }
  });
}

// ---- The rules --------------------------------------------------------

describe("what an organization report may say", () => {
  it("has a label for every reason, and no others", () => {
    expect(Object.keys(ORGANIZATION_REPORT_REASON_LABELS).sort()).toEqual(
      [...ORGANIZATION_REPORT_REASONS].sort(),
    );
    for (const label of Object.values(ORGANIZATION_REPORT_REASON_LABELS)) {
      expect(label.length).toBeGreaterThan(5);
    }
  });

  it("is limited to ten a day, a product decision that should change on purpose", () => {
    expect(MAX_ORGANIZATION_REPORTS_PER_DAY).toBe(10);
    expect(ORGANIZATION_REPORT_WINDOW_MS).toBe(DAY);
  });
});

// ---- Reporting --------------------------------------------------------

describe("reporting an organization", () => {
  it("needs a signed-in person", async () => {
    const s = await setup();
    await expect(
      s.t.mutation(api.organizationReports.report, {
        organizationId: s.ids.wema,
        reason: "NOT_REAL",
      }),
    ).rejects.toThrow("You must be signed in.");
    expect(await reportRows(s.t)).toHaveLength(0);
  });

  it("is kept for staff, with who made it and when", async () => {
    const s = await setup();
    await reportOf(
      s.alice,
      s.ids.wema,
      "MISLEADING_PAGE",
      "  The website sells pills.  ",
    );
    const [row] = await reportRows(s.t);
    expect(row).toMatchObject({
      organizationId: s.ids.wema,
      reason: "MISLEADING_PAGE",
      details: "The website sells pills.",
      status: "OPEN",
      createdAt: NOW,
    });
    expect(row.resolvedBy).toBeUndefined();
    expect(row.resolvedAt).toBeUndefined();
  });

  it("keeps no details when none are given", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.wema, "IMPERSONATION", "   ");
    expect((await reportRows(s.t))[0].details).toBeUndefined();
  });

  it.each(ORGANIZATION_REPORT_REASONS)(
    "takes the reason %s",
    async (reason) => {
      const s = await setup();
      await reportOf(
        s.alice,
        s.ids.wema,
        reason,
        reason === "OTHER" ? "Something is wrong here." : undefined,
      );
      expect((await reportRows(s.t))[0].reason).toBe(reason);
    },
  );

  it("turns away a reason it doesn't know, and one a fundraiser report has", async () => {
    const s = await setup();
    for (const reason of ["FRAUD", "SCAM", ""]) {
      await expect(
        s.alice.mutation(api.organizationReports.report, {
          organizationId: s.ids.wema,
          // @ts-expect-error deliberately not one of the reasons
          reason,
        }),
      ).rejects.toThrow();
    }
    expect(await reportRows(s.t)).toHaveLength(0);
  });

  it("asks for a few words when the reason is 'something else'", async () => {
    const s = await setup();
    await expect(reportOf(s.alice, s.ids.wema, "OTHER")).rejects.toThrow(
      "Tell us in a few words what is wrong.",
    );
    await expect(
      reportOf(
        s.alice,
        s.ids.wema,
        "OTHER",
        "x".repeat(MIN_OTHER_DETAILS_LENGTH - 1),
      ),
    ).rejects.toThrow("Tell us in a few words what is wrong.");
    await reportOf(
      s.alice,
      s.ids.wema,
      "OTHER",
      "x".repeat(MIN_OTHER_DETAILS_LENGTH),
    );
    expect(await reportRows(s.t)).toHaveLength(1);
  });

  it("stops details that run too long", async () => {
    const s = await setup();
    await expect(
      reportOf(
        s.alice,
        s.ids.wema,
        "NOT_REAL",
        "x".repeat(MAX_REPORT_DETAILS_LENGTH + 1),
      ),
    ).rejects.toThrow("Keep it under 1,000 characters.");
    await reportOf(
      s.alice,
      s.ids.wema,
      "NOT_REAL",
      "x".repeat(MAX_REPORT_DETAILS_LENGTH),
    );
    expect(await reportRows(s.t)).toHaveLength(1);
  });

  it("isn't for people who belong to the organization", async () => {
    const s = await setup();
    // Its owner, an admin and a member, a moderator who is a member, and
    // a moderator who created one without a membership row.
    for (const who of [s.owner, s.orgAdmin, s.member, s.modMember]) {
      await expect(reportOf(who, s.ids.wema)).rejects.toThrow(
        "You can't report an organization you belong to.",
      );
    }
    await expect(reportOf(s.mod, s.ids.modsOwn)).rejects.toThrow(
      "You can't report an organization you belong to.",
    );
    expect(await reportRows(s.t)).toHaveLength(0);

    // Belonging to one organization says nothing about another.
    await reportOf(s.member, s.ids.second);
    expect(await reportRows(s.t, s.ids.second)).toHaveLength(1);
  });

  it("finds an organization the public can see, and says nothing about the rest", async () => {
    const s = await setup();
    await expect(reportOf(s.alice, s.ids.rejected)).rejects.toThrow(
      "Organization not found.",
    );
    await reportOf(s.alice, s.ids.pending);
    await reportOf(s.alice, s.ids.unverified);
    expect(await reportRows(s.t)).toHaveLength(2);

    // One that was deleted reads the same as one that was rejected.
    await s.t.run((ctx) => ctx.db.delete(s.ids.second));
    await expect(reportOf(s.alice, s.ids.second)).rejects.toThrow(
      "Organization not found.",
    );
  });

  it("changes nothing when the same person reports again before staff look", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.wema, "NOT_REAL");
    await reportOf(s.alice, s.ids.wema, "NOT_REAL");
    // Even with another reason, theirs is still waiting.
    await reportOf(s.alice, s.ids.wema, "MISLEADING_PAGE");
    const rows = await reportRows(s.t);
    expect(rows).toHaveLength(1);
    expect(rows[0].reason).toBe("NOT_REAL");
  });

  it("counts a different person's report", async () => {
    const s = await setup();
    await reportedBy([s.alice, s.bob, s.stranger], s.ids.wema);
    expect(await reportRows(s.t, s.ids.wema)).toHaveLength(3);
  });

  it("takes a new report from someone whose last one was closed", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.wema);
    await dismiss(s.mod, s.ids.wema);
    await reportOf(s.alice, s.ids.wema);
    const rows = await reportRows(s.t, s.ids.wema);
    expect(rows.map((row) => row.status).sort()).toEqual(["DISMISSED", "OPEN"]);
  });

  it("never changes the organization, however many people report it", async () => {
    const s = await setup();
    const before = await orgDoc(s.t, s.ids.wema);
    await reportedBy([s.alice, s.bob, s.carol, s.stranger], s.ids.wema);
    expect(await orgDoc(s.t, s.ids.wema)).toEqual(before);

    // And its page is still there for everyone.
    const page = await s.t.query(api.organizations.getPublicOrganization, {
      slug: "wema-centre",
    });
    expect(page?.name).toBe("Wema Centre");
  });

  describe("the daily limit", () => {
    async function manyOrganizations(s: S, count: number) {
      return await s.t.run(async (ctx) => {
        const ids: Id<"organizations">[] = [];
        for (let i = 0; i < count; i++) {
          ids.push(
            await ctx.db.insert("organizations", {
              name: `Organization ${i}`,
              slug: `organization-${i}`,
              verificationStatus: "VERIFIED",
              createdBy: s.ids.owner,
              createdAt: NOW,
              updatedAt: NOW,
            }),
          );
        }
        return ids;
      });
    }

    it("lets one person report so many organizations in a day, and no more", async () => {
      const s = await setup();
      const ids = await manyOrganizations(
        s,
        MAX_ORGANIZATION_REPORTS_PER_DAY + 1,
      );
      for (const id of ids.slice(0, MAX_ORGANIZATION_REPORTS_PER_DAY)) {
        await reportOf(s.alice, id);
      }
      await expect(
        reportOf(s.alice, ids[MAX_ORGANIZATION_REPORTS_PER_DAY]),
      ).rejects.toThrow("You've sent a lot of reports today.");
      expect(await reportRows(s.t)).toHaveLength(
        MAX_ORGANIZATION_REPORTS_PER_DAY,
      );

      // Someone else is not held to it.
      await reportOf(s.bob, ids[MAX_ORGANIZATION_REPORTS_PER_DAY]);
    });

    it("starts again once the day is up, and not before", async () => {
      const s = await setup();
      const ids = await manyOrganizations(
        s,
        MAX_ORGANIZATION_REPORTS_PER_DAY + 1,
      );
      for (const id of ids.slice(0, MAX_ORGANIZATION_REPORTS_PER_DAY)) {
        await reportOf(s.alice, id);
      }
      const last = ids[MAX_ORGANIZATION_REPORTS_PER_DAY];

      vi.setSystemTime(NOW + ORGANIZATION_REPORT_WINDOW_MS - HOUR);
      await expect(reportOf(s.alice, last)).rejects.toThrow(
        "You've sent a lot of reports today.",
      );

      vi.setSystemTime(NOW + ORGANIZATION_REPORT_WINDOW_MS + HOUR);
      await reportOf(s.alice, last);
    });

    it("doesn't count a repeat of a report that is still waiting", async () => {
      const s = await setup();
      const ids = await manyOrganizations(s, MAX_ORGANIZATION_REPORTS_PER_DAY);
      await reportOf(s.alice, ids[0]);
      for (let i = 0; i < 5; i++) await reportOf(s.alice, ids[0]);
      for (const id of ids.slice(1)) await reportOf(s.alice, id);
      expect(await reportRows(s.t)).toHaveLength(
        MAX_ORGANIZATION_REPORTS_PER_DAY,
      );
    });

    it("doesn't count a report that was refused", async () => {
      const s = await setup();
      const ids = await manyOrganizations(s, MAX_ORGANIZATION_REPORTS_PER_DAY);
      for (let i = 0; i < 5; i++) {
        await expect(reportOf(s.alice, s.ids.rejected)).rejects.toThrow();
        await expect(reportOf(s.alice, ids[0], "OTHER")).rejects.toThrow();
        await expect(
          reportOf(s.alice, ids[0], "NOT_REAL", "x".repeat(2000)),
        ).rejects.toThrow();
      }
      for (const id of ids) await reportOf(s.alice, id);
    });

    it("is kept apart from the limit on reporting fundraisers", async () => {
      const s = await setup();
      await reportOf(s.alice, s.ids.wema);
      const keys = await s.t.run(async (ctx) =>
        (await ctx.db.query("rateLimits").collect()).map((row) => row.key),
      );
      expect(keys).toHaveLength(1);
      expect(keys[0]).toMatch(/^organizationReport:/);
    });
  });
});

// ---- The staff queue --------------------------------------------------

describe("the reported organizations", () => {
  it("is for staff only", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.wema);
    expect(await s.t.query(api.organizationReports.listReported, {})).toEqual(
      [],
    );
    for (const who of [s.alice, s.stranger, s.owner, s.orgAdmin]) {
      expect(await queue(who)).toEqual([]);
    }
    expect(await queue(s.mod)).toHaveLength(1);
    expect(await queue(s.staffAdmin)).toHaveLength(1);
  });

  it("is empty when nobody has reported anything", async () => {
    const s = await setup();
    expect(await queue(s.mod)).toEqual([]);
  });

  it("gathers an organization's reports into one row", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.wema, "NOT_REAL");
    vi.setSystemTime(NOW + HOUR);
    await reportOf(s.bob, s.ids.wema, "NOT_REAL");
    await reportOf(s.carol, s.ids.wema, "MISLEADING_PAGE");

    const rows = await queue(s.mod);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      organizationId: s.ids.wema,
      name: "Wema Centre",
      verificationStatus: "VERIFIED",
      ownerName: "Olive Owner",
      reportCount: 3,
      firstReportedAt: NOW,
    });
    expect(rows[0].reasons).toEqual(
      expect.arrayContaining([
        { reason: "NOT_REAL", count: 2 },
        { reason: "MISLEADING_PAGE", count: 1 },
      ]),
    );
    expect(rows[0].reasons).toHaveLength(2);
  });

  it("puts the organization with the most reports first, then the oldest", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.second);
    vi.setSystemTime(NOW + HOUR);
    await reportOf(s.alice, s.ids.pending);
    await reportOf(s.bob, s.ids.pending);
    vi.setSystemTime(NOW + 2 * HOUR);
    await reportOf(s.alice, s.ids.wema);

    const rows = await queue(s.mod);
    // Two reports first; then the one reported longest ago.
    expect(rows.map((row) => row.name)).toEqual([
      "Newcomers",
      "Kijani Trust",
      "Wema Centre",
    ]);
  });

  it("leaves out reports that have been dealt with", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.wema);
    await reportOf(s.alice, s.ids.second);
    await dismiss(s.mod, s.ids.wema);
    expect((await queue(s.mod)).map((row) => row.name)).toEqual([
      "Kijani Trust",
    ]);
    await handled(s.mod, s.ids.second);
    expect(await queue(s.mod)).toEqual([]);
  });

  it("stops at a screenful", async () => {
    const s = await setup();
    await insertReported(s, 60);
    expect(await queue(s.mod)).toHaveLength(50);
  });
});

// ---- The review page --------------------------------------------------

describe("the reports on an organization's review page", () => {
  it("is for staff only", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.wema);
    for (const who of [
      s.t,
      s.alice,
      s.stranger,
      s.owner,
      s.orgAdmin,
      s.member,
    ]) {
      expect(await forStaff(who as Client, s.ids.wema)).toBeNull();
    }
    expect(await forStaff(s.mod, s.ids.wema)).not.toBeNull();
    expect(await forStaff(s.staffAdmin, s.ids.wema)).not.toBeNull();
  });

  it("says nothing for an address that was mistyped, instead of failing", async () => {
    const s = await setup();
    expect(await forStaff(s.mod, "not-an-id")).toBeNull();
    expect(await forStaff(s.mod, "")).toBeNull();
    await s.t.run((ctx) => ctx.db.delete(s.ids.second));
    expect(await forStaff(s.mod, s.ids.second)).toBeNull();
  });

  it("is empty for an organization nobody has reported", async () => {
    const s = await setup();
    expect(await forStaff(s.mod, s.ids.wema)).toEqual({
      canDecide: true,
      reports: [],
    });
  });

  it("shows who reported it and what they said, the open reports first", async () => {
    const s = await setup();
    await reportOf(
      s.alice,
      s.ids.wema,
      "MISLEADING_PAGE",
      "The website sells pills.",
    );
    vi.setSystemTime(NOW + HOUR);
    await reportOf(s.bob, s.ids.wema, "NOT_REAL");
    await dismiss(s.mod, s.ids.wema, "Checked the registration.");
    vi.setSystemTime(NOW + 2 * HOUR);
    await reportOf(s.carol, s.ids.wema, "IMPERSONATION");

    const seen = await forStaff(s.mod, s.ids.wema);
    expect(
      seen?.reports.map((report) => [report.reporterName, report.status]),
    ).toEqual([
      ["Carol Achieng", "OPEN"],
      // Closed ones, newest first.
      ["Bob Otieno", "DISMISSED"],
      ["Alice Wanjiru", "DISMISSED"],
    ]);
    expect(seen?.reports[0]).toMatchObject({
      reporterEmail: "auth_carol@example.test",
      reason: "IMPERSONATION",
      details: null,
      createdAt: NOW + 2 * HOUR,
      resolvedAt: null,
      resolvedByName: null,
      resolutionNote: null,
    });
    expect(seen?.reports[2]).toMatchObject({
      details: "The website sells pills.",
      resolvedByName: "Mo Derator",
      resolutionNote: "Checked the registration.",
      resolvedAt: NOW + HOUR,
    });
  });

  it("works for an organization in any state, and keeps other organizations apart", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.pending);
    await reportOf(s.alice, s.ids.wema);
    // Rejected after it was reported.
    await s.t.run((ctx) =>
      ctx.db.patch(s.ids.pending, { verificationStatus: "REJECTED" }),
    );
    expect((await forStaff(s.mod, s.ids.pending))?.reports).toHaveLength(1);
    expect((await forStaff(s.mod, s.ids.wema))?.reports).toHaveLength(1);
    expect((await forStaff(s.mod, s.ids.second))?.reports).toHaveLength(0);
  });

  it("says whether this staff member may decide", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.wema);
    await reportOf(s.alice, s.ids.modsOwn);
    expect((await forStaff(s.mod, s.ids.wema))?.canDecide).toBe(true);
    expect((await forStaff(s.staffAdmin, s.ids.wema))?.canDecide).toBe(true);
    // A moderator who is a member of it, and one who created another.
    expect((await forStaff(s.modMember, s.ids.wema))?.canDecide).toBe(false);
    expect((await forStaff(s.mod, s.ids.modsOwn))?.canDecide).toBe(false);
  });
});

// ---- Staff decisions --------------------------------------------------

describe.each([
  [
    "dismissing the reports",
    dismiss,
    "ORGANIZATION_REPORTS_DISMISSED",
    "DISMISSED",
  ],
  [
    "marking the reports handled",
    handled,
    "ORGANIZATION_REPORTS_HANDLED",
    "ACTIONED",
  ],
] as const)("%s", (_name, decide, action, status) => {
  it("is for staff", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.wema);
    await expect(decide(s.t as unknown as Client, s.ids.wema)).rejects.toThrow(
      "You must be signed in.",
    );
    for (const who of [s.alice, s.stranger, s.owner, s.orgAdmin, s.member]) {
      await expect(decide(who, s.ids.wema)).rejects.toThrow(
        "You don't have permission to do that.",
      );
    }
    expect((await reportRows(s.t))[0].status).toBe("OPEN");
    expect(await auditRows(s.t)).toHaveLength(0);
  });

  it("works for a moderator and for an admin", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.wema);
    await reportOf(s.alice, s.ids.second);
    await decide(s.mod, s.ids.wema);
    await decide(s.staffAdmin, s.ids.second);
    expect((await reportRows(s.t)).map((row) => row.status)).toEqual([
      status,
      status,
    ]);
  });

  it("closes the open reports on it and leaves the rest as they were", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.wema);
    await reportOf(s.bob, s.ids.wema);
    await reportOf(s.alice, s.ids.second);
    await s.t.run(async (ctx) => {
      await ctx.db.insert("organizationReports", {
        organizationId: s.ids.wema,
        reporterUserId: s.ids.owner,
        reason: "NOT_REAL",
        status: "DISMISSED",
        resolvedAt: NOW - DAY,
        createdAt: NOW - 2 * DAY,
      });
    });
    vi.setSystemTime(NOW + HOUR);
    await decide(s.mod, s.ids.wema);

    const wema = await reportRows(s.t, s.ids.wema);
    expect(wema).toHaveLength(3);
    const closedNow = wema.filter((row) => row.resolvedAt === NOW + HOUR);
    expect(closedNow).toHaveLength(2);
    for (const row of closedNow) {
      expect(row.status).toBe(status);
      expect(row.resolvedBy).toBe(s.ids.mod);
    }
    // The old one kept its own time, and another organization's is untouched.
    expect(wema.find((row) => row.resolvedAt === NOW - DAY)?.status).toBe(
      "DISMISSED",
    );
    expect((await reportRows(s.t, s.ids.second))[0].status).toBe("OPEN");
  });

  it("goes in the audit log, against the organization", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.wema);
    vi.setSystemTime(NOW + HOUR);
    await decide(s.mod, s.ids.wema, NOTE);
    const rows = await auditRows(s.t);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      action,
      actorId: s.ids.mod,
      organizationId: s.ids.wema,
      note: NOTE,
      createdAt: NOW + HOUR,
    });

    // And in the history on the organization's own review page.
    const review = await s.mod.query(api.admin.getOrganizationForReview, {
      organizationId: s.ids.wema,
    });
    expect(review?.history[0]).toMatchObject({ action, note: NOTE });
  });

  it("changes nothing about the organization itself", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.wema);
    const before = await orgDoc(s.t, s.ids.wema);
    await decide(s.mod, s.ids.wema);
    expect(await orgDoc(s.t, s.ids.wema)).toEqual(before);
  });

  it("records nothing when nothing was waiting", async () => {
    const s = await setup();
    await decide(s.mod, s.ids.wema);
    await reportOf(s.alice, s.ids.wema);
    await decide(s.mod, s.ids.wema);
    await decide(s.mod, s.ids.wema);
    expect(await auditRows(s.t)).toHaveLength(1);
  });

  it("says when there is no such organization", async () => {
    const s = await setup();
    await s.t.run((ctx) => ctx.db.delete(s.ids.second));
    await expect(decide(s.mod, s.ids.second)).rejects.toThrow(
      "Organization not found.",
    );
  });

  it("isn't for staff who belong to the organization, and changes nothing", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.wema);
    await reportOf(s.alice, s.ids.modsOwn);
    // A moderator who is a member, and one who created a different one.
    await expect(decide(s.modMember, s.ids.wema)).rejects.toThrow(
      "You can't decide on reports about an organization you belong to.",
    );
    await expect(decide(s.mod, s.ids.modsOwn)).rejects.toThrow(
      "You can't decide on reports about an organization you belong to.",
    );
    expect((await reportRows(s.t)).map((row) => row.status)).toEqual([
      "OPEN",
      "OPEN",
    ]);
    expect(await auditRows(s.t)).toHaveLength(0);

    // Someone else on staff can.
    await decide(s.staffAdmin, s.ids.modsOwn);
    expect((await reportRows(s.t, s.ids.modsOwn))[0].status).toBe(status);
  });

  it("brings the organization back to the queue when it is reported again", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.wema);
    await decide(s.mod, s.ids.wema);
    expect(await queue(s.mod)).toEqual([]);
    await reportOf(s.alice, s.ids.wema);
    expect((await queue(s.mod)).map((row) => row.name)).toEqual([
      "Wema Centre",
    ]);
  });
});

describe("dismissing the reports", () => {
  it("doesn't need a note, and records none", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.wema);
    await dismiss(s.mod, s.ids.wema);
    expect((await reportRows(s.t))[0].resolutionNote).toBeUndefined();
    expect((await auditRows(s.t))[0].note).toBeUndefined();
  });

  it("treats a blank note as no note, and stops one that is too long", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.wema);
    await expect(dismiss(s.mod, s.ids.wema, "x".repeat(1001))).rejects.toThrow(
      "Keep notes under 1000 characters.",
    );
    expect((await reportRows(s.t))[0].status).toBe("OPEN");
    await dismiss(s.mod, s.ids.wema, "   ");
    expect((await reportRows(s.t))[0].resolutionNote).toBeUndefined();
  });

  it("keeps the note with the reports it closed", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.wema);
    await dismiss(s.mod, s.ids.wema, "  Registration checked.  ");
    expect((await reportRows(s.t))[0]).toMatchObject({
      status: "DISMISSED",
      resolutionNote: "Registration checked.",
    });
  });
});

describe("marking the reports handled", () => {
  it("needs a note saying what was done", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.wema);
    for (const note of ["", "   ", "x".repeat(MIN_HANDLED_NOTE_LENGTH - 1)]) {
      await expect(handled(s.mod, s.ids.wema, note)).rejects.toThrow(
        `Say what was done (at least ${MIN_HANDLED_NOTE_LENGTH} characters).`,
      );
    }
    expect((await reportRows(s.t))[0].status).toBe("OPEN");
    expect(await auditRows(s.t)).toHaveLength(0);

    await handled(s.mod, s.ids.wema, "x".repeat(MIN_HANDLED_NOTE_LENGTH));
    expect((await reportRows(s.t))[0].status).toBe("ACTIONED");
  });

  it("keeps the trimmed note with the reports it closed", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.wema);
    await handled(s.mod, s.ids.wema, `  ${NOTE}  `);
    expect((await reportRows(s.t))[0].resolutionNote).toBe(NOTE);
  });

  it("stops a note that is too long", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.wema);
    await expect(handled(s.mod, s.ids.wema, "x".repeat(1001))).rejects.toThrow(
      "Keep notes under 1000 characters.",
    );
    expect((await reportRows(s.t))[0].status).toBe("OPEN");
  });
});

// ---- The count on the admin overview ---------------------------------

describe("the count on the admin overview", () => {
  it("counts the organizations with reports waiting, not the reports", async () => {
    const s = await setup();
    const attention = () => s.mod.query(api.admin.getAttentionCounts, {});
    expect((await attention()).organizationsReported).toEqual({
      count: 0,
      capped: false,
    });

    await reportedBy([s.alice, s.bob, s.carol], s.ids.wema);
    await reportOf(s.alice, s.ids.second);
    expect((await attention()).organizationsReported).toEqual({
      count: 2,
      capped: false,
    });

    await dismiss(s.mod, s.ids.wema);
    expect((await attention()).organizationsReported.count).toBe(1);
    await handled(s.mod, s.ids.second);
    expect((await attention()).organizationsReported.count).toBe(0);
  });

  it("counts up to a hundred, then says there are more", async () => {
    const s = await setup();
    const attention = () => s.mod.query(api.admin.getAttentionCounts, {});

    await insertReported(s, 100);
    expect((await attention()).organizationsReported).toEqual({
      count: 100,
      capped: false,
    });

    await insertReported(s, 1);
    expect((await attention()).organizationsReported).toEqual({
      count: 100,
      capped: true,
    });
  });

  it("is kept apart from the count of reported fundraisers", async () => {
    const s = await setup();
    await reportOf(s.alice, s.ids.wema);
    const counts = await s.mod.query(api.admin.getAttentionCounts, {});
    expect(counts.organizationsReported.count).toBe(1);
    expect(counts.fundraisersReported.count).toBe(0);
  });

  it("is for staff only", async () => {
    const s = await setup();
    await expect(
      s.alice.query(api.admin.getAttentionCounts, {}),
    ).rejects.toThrow("You don't have permission to do that.");
  });
});
