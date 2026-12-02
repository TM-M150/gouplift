import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type MutationCtx } from "./_generated/server";
import { checkReportDetails } from "../lib/fundraiser-reports";
import {
  MAX_ORGANIZATION_REPORTS_PER_DAY,
  MIN_HANDLED_NOTE_LENGTH,
  ORGANIZATION_REPORT_REASONS,
  ORGANIZATION_REPORT_WINDOW_MS,
} from "../lib/organization-reports";
import { cleanNote, logAction } from "./lib/adminAudit";
import { isPartOfOrganization } from "./lib/orgAccess";
import { literalUnion } from "./lib/organizationValidators";
import { isPubliclyVisible } from "./lib/publicOrganizations";
import { consumeRateLimit } from "./lib/rateLimit";
import { getCurrentUserDoc, getStaffUser, requireStaff } from "./lib/staff";

// Reporting an organization, and what staff do about it.
//
// Anyone signed in who isn't part of an organization can report its public
// page, once at a time, and the organization is never told who did. A report
// changes nothing by itself: it goes in a queue for staff, so a crowd (or a
// rival) can't damage an organization by clicking.
//
// Staff close reports as dismissed (they looked and it can stay) or handled
// (they did something: cleared part of the page, held payouts, suspended a
// fundraiser). What staff can do to the organization itself lives in admin.ts.
// Staff who belong to an organization don't decide on reports about it.

const reasonValidator = literalUnion(ORGANIZATION_REPORT_REASONS);

// Open reports read for the staff queue, and organizations shown from them.
const REPORT_SCAN_LIMIT = 200;
const QUEUE_LIMIT = 50;
// Open reports on one organization closed at once.
const RESOLVE_LIMIT = 200;
// What the review page shows of one organization.
const REVIEW_REPORT_LIMIT = 50;

const NOT_YOUR_DECISION =
  "You can't decide on reports about an organization you belong to.";

async function requireUser(ctx: Parameters<typeof getCurrentUserDoc>[0]) {
  const user = await getCurrentUserDoc(ctx);
  if (!user) throw new ConvexError("You must be signed in.");
  return user;
}

/** Closes the open reports on an organization. Says how many it closed. */
async function resolveOpenReports(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
  status: "ACTIONED" | "DISMISSED",
  staffId: Id<"users">,
  note: string | undefined,
): Promise<number> {
  const open = await ctx.db
    .query("organizationReports")
    .withIndex("by_organizationId_and_status", (q) =>
      q.eq("organizationId", organizationId).eq("status", "OPEN"),
    )
    .take(RESOLVE_LIMIT);
  const now = Date.now();
  for (const report of open) {
    await ctx.db.patch(report._id, {
      status,
      resolvedBy: staffId,
      resolvedAt: now,
      resolutionNote: note,
    });
  }
  return open.length;
}

// ---- Reporting --------------------------------------------------------

/**
 * Tells staff an organization's page shouldn't be there. One open report per
 * person per organization: reporting again while theirs is still waiting
 * changes nothing, and doesn't count against the daily limit.
 */
export const report = mutation({
  args: {
    organizationId: v.id("organizations"),
    reason: reasonValidator,
    details: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);

    // Only a page the public can see can be reported, and to everyone else any
    // other one doesn't exist.
    const organization = await ctx.db.get(args.organizationId);
    if (!organization || !isPubliclyVisible(organization)) {
      throw new ConvexError("Organization not found.");
    }
    if (await isPartOfOrganization(ctx, user._id, organization)) {
      throw new ConvexError("You can't report an organization you belong to.");
    }

    const checked = checkReportDetails(args.reason, args.details);
    if (!checked.ok) throw new ConvexError(checked.problem);

    const already = await ctx.db
      .query("organizationReports")
      .withIndex("by_organizationId_and_reporterUserId_and_status", (q) =>
        q
          .eq("organizationId", organization._id)
          .eq("reporterUserId", user._id)
          .eq("status", "OPEN"),
      )
      .first();
    if (already) return null;

    const limit = await consumeRateLimit(
      ctx,
      `organizationReport:${user._id}`,
      {
        max: MAX_ORGANIZATION_REPORTS_PER_DAY,
        windowMs: ORGANIZATION_REPORT_WINDOW_MS,
      },
    );
    if (!limit.allowed) {
      throw new ConvexError(
        "You've sent a lot of reports today. Please try again tomorrow.",
      );
    }

    await ctx.db.insert("organizationReports", {
      organizationId: organization._id,
      reporterUserId: user._id,
      reason: args.reason,
      details: checked.details,
      status: "OPEN",
      createdAt: Date.now(),
    });
    return null;
  },
});

// ---- Staff queue ------------------------------------------------------

/**
 * The organizations with open reports: the one with the most reports first, and
 * among those the one reported longest ago. Quietly empty for everyone but
 * staff.
 */
export const listReported = query({
  args: {},
  returns: v.array(
    v.object({
      organizationId: v.id("organizations"),
      name: v.string(),
      verificationStatus: v.union(
        v.literal("UNVERIFIED"),
        v.literal("PENDING_REVIEW"),
        v.literal("VERIFIED"),
        v.literal("REJECTED"),
      ),
      ownerName: v.union(v.string(), v.null()),
      reportCount: v.number(),
      reasons: v.array(
        v.object({ reason: reasonValidator, count: v.number() }),
      ),
      firstReportedAt: v.number(),
    }),
  ),
  handler: async (ctx) => {
    const staff = await getStaffUser(ctx);
    if (!staff) return [];

    const open = await ctx.db
      .query("organizationReports")
      .withIndex("by_status_and_createdAt", (q) => q.eq("status", "OPEN"))
      .order("asc")
      .take(REPORT_SCAN_LIMIT);

    const grouped = new Map<
      Id<"organizations">,
      {
        firstAt: number;
        count: number;
        reasons: Map<Doc<"organizationReports">["reason"], number>;
      }
    >();
    for (const item of open) {
      const entry = grouped.get(item.organizationId) ?? {
        firstAt: item.createdAt,
        count: 0,
        reasons: new Map(),
      };
      entry.count += 1;
      entry.reasons.set(item.reason, (entry.reasons.get(item.reason) ?? 0) + 1);
      grouped.set(item.organizationId, entry);
    }

    const ordered = [...grouped].sort(
      ([, a], [, b]) => b.count - a.count || a.firstAt - b.firstAt,
    );

    const rows = [];
    for (const [organizationId, entry] of ordered) {
      if (rows.length >= QUEUE_LIMIT) break;
      const organization = await ctx.db.get(organizationId);
      if (!organization) continue;
      const owner = await ctx.db.get(organization.createdBy);
      rows.push({
        organizationId,
        name: organization.name,
        verificationStatus: organization.verificationStatus,
        ownerName: owner?.displayName ?? null,
        reportCount: entry.count,
        reasons: [...entry.reasons].map(([reason, count]) => ({
          reason,
          count,
        })),
        firstReportedAt: entry.firstAt,
      });
    }
    return rows;
  },
});

// ---- The review page --------------------------------------------------

/**
 * The reports made about one organization, for its review page: who reported
 * it and why, the open ones first and then those already closed (with what
 * staff said). `canDecide` is false for staff who belong to the organization.
 * Null for everyone but staff.
 */
export const getForStaff = query({
  // A string, not an id: the page takes it from the address bar, and a
  // mistyped address should read as "not found" rather than fail validation.
  args: { organizationId: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      canDecide: v.boolean(),
      reports: v.array(
        v.object({
          _id: v.id("organizationReports"),
          reason: reasonValidator,
          details: v.union(v.string(), v.null()),
          status: v.union(
            v.literal("OPEN"),
            v.literal("ACTIONED"),
            v.literal("DISMISSED"),
          ),
          createdAt: v.number(),
          reporterName: v.string(),
          reporterEmail: v.string(),
          resolvedAt: v.union(v.number(), v.null()),
          resolvedByName: v.union(v.string(), v.null()),
          resolutionNote: v.union(v.string(), v.null()),
        }),
      ),
    }),
  ),
  handler: async (ctx, args) => {
    const staff = await getStaffUser(ctx);
    if (!staff) return null;

    const organizationId = ctx.db.normalizeId(
      "organizations",
      args.organizationId,
    );
    if (!organizationId) return null;
    const organization = await ctx.db.get(organizationId);
    if (!organization) return null;

    // Open reports first, then the ones already dealt with, newest first.
    const reports: Doc<"organizationReports">[] = [];
    for (const status of ["OPEN", "ACTIONED", "DISMISSED"] as const) {
      if (reports.length >= REVIEW_REPORT_LIMIT) break;
      reports.push(
        ...(await ctx.db
          .query("organizationReports")
          .withIndex("by_organizationId_and_status", (q) =>
            q.eq("organizationId", organization._id).eq("status", status),
          )
          .order("desc")
          .take(REVIEW_REPORT_LIMIT - reports.length)),
      );
    }

    return {
      canDecide: !(await isPartOfOrganization(ctx, staff._id, organization)),
      reports: await Promise.all(
        reports.map(async (item) => {
          const reporter = await ctx.db.get(item.reporterUserId);
          const resolver = item.resolvedBy
            ? await ctx.db.get(item.resolvedBy)
            : null;
          return {
            _id: item._id,
            reason: item.reason,
            details: item.details ?? null,
            status: item.status,
            createdAt: item.createdAt,
            reporterName: reporter?.displayName ?? "Deleted account",
            reporterEmail: reporter?.email ?? "",
            resolvedAt: item.resolvedAt ?? null,
            resolvedByName: item.resolvedBy
              ? (resolver?.displayName ?? "Deleted account")
              : null,
            resolutionNote: item.resolutionNote ?? null,
          };
        }),
      ),
    };
  },
});

// ---- Staff decisions --------------------------------------------------

/**
 * Staff looked and the organization can stay as it is: the open reports on it
 * are closed. If someone reports it again, it comes back to the queue.
 */
export const dismissReports = mutation({
  args: { organizationId: v.id("organizations"), note: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const staff = await requireStaff(ctx);

    const organization = await ctx.db.get(args.organizationId);
    if (!organization) throw new ConvexError("Organization not found.");
    if (await isPartOfOrganization(ctx, staff._id, organization)) {
      throw new ConvexError(NOT_YOUR_DECISION);
    }

    const note = cleanNote(args.note);
    const closed = await resolveOpenReports(
      ctx,
      organization._id,
      "DISMISSED",
      staff._id,
      note,
    );
    // Nothing was waiting, so there is nothing to record.
    if (closed === 0) return null;

    await logAction(ctx, {
      actorId: staff._id,
      action: "ORGANIZATION_REPORTS_DISMISSED",
      organizationId: organization._id,
      note,
    });
    return null;
  },
});

/**
 * Staff did something about what was reported (cleared part of the page, held
 * payouts, suspended a fundraiser...): the open reports on it are closed as
 * handled, with a note saying what was done.
 */
export const markHandled = mutation({
  args: { organizationId: v.id("organizations"), note: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const staff = await requireStaff(ctx);

    const organization = await ctx.db.get(args.organizationId);
    if (!organization) throw new ConvexError("Organization not found.");
    if (await isPartOfOrganization(ctx, staff._id, organization)) {
      throw new ConvexError(NOT_YOUR_DECISION);
    }

    const note = cleanNote(args.note);
    if (!note || note.length < MIN_HANDLED_NOTE_LENGTH) {
      throw new ConvexError(
        `Say what was done (at least ${MIN_HANDLED_NOTE_LENGTH} characters).`,
      );
    }

    const closed = await resolveOpenReports(
      ctx,
      organization._id,
      "ACTIONED",
      staff._id,
      note,
    );
    if (closed === 0) return null;

    await logAction(ctx, {
      actorId: staff._id,
      action: "ORGANIZATION_REPORTS_HANDLED",
      organizationId: organization._id,
      note,
    });
    return null;
  },
});
