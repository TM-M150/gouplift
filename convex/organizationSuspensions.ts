import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query, type QueryCtx } from "./_generated/server";
import {
  cleanNote,
  logAction,
  MIN_REJECTION_REASON_LENGTH,
} from "./lib/adminAudit";
import { isSuspended as isFundraiserSuspended } from "./lib/fundraiserAccess";
import {
  reinstateFundraiser,
  suspendFundraiser,
} from "./lib/fundraiserSuspension";
import { isPartOfOrganization } from "./lib/orgAccess";
import { resolveOpenOrganizationReports } from "./lib/organizationReportResolution";
import {
  getCurrentUserDoc,
  getStaffUser,
  isActiveStaff,
  requireStaff,
} from "./lib/staff";

// Suspending an organization, and putting it back.
//
// A suspended organization is off the public site (its page, the lists and
// search, the sitemap, the link on its fundraisers' pages) and can't start new
// fundraisers. Its team still sees it, with the reason. Staff can also take
// its fundraisers down in the same step, which holds their payouts too, so
// money doesn't leave while it is being looked into. Lifting the suspension
// puts back the organization and only the fundraisers it took down; releasing
// a payout hold stays an admin's decision (see admin.ts).
//
// A suspension changes nothing about its verification: the organization comes
// back exactly as it was. Staff who belong to an organization don't decide on
// it.

// The fundraisers of one organization suspended or put back at once.
const CASCADE_LIMIT = 200;
// A fundraiser is taken down with its organization when it is, or was, open to
// the public. Drafts, ones turned away and ones its organizer cancelled have
// nothing to take down and no money to hold.
const CASCADE_STATUSES: ReadonlySet<Doc<"fundraisers">["status"]> = new Set([
  "ACTIVE",
  "PAUSED",
  "COMPLETED",
  "EXPIRED",
]);
const QUEUE_LIMIT = 50;
const HISTORY_LIMIT = 10;

const NOT_YOUR_DECISION = "You can't decide on an organization you belong to.";

async function nameOf(
  ctx: QueryCtx,
  userId: Id<"users"> | undefined,
): Promise<string> {
  if (!userId) return "Deleted account";
  const user = await ctx.db.get(userId);
  return user?.displayName ?? "Deleted account";
}

/** The organization's fundraisers that suspending it would take down. */
async function fundraisersToTakeDown(
  ctx: QueryCtx,
  organizationId: Id<"organizations">,
): Promise<{ fundraisers: Doc<"fundraisers">[]; tooMany: boolean }> {
  const rows = await ctx.db
    .query("fundraisers")
    .withIndex("by_organizationId", (q) =>
      q.eq("organizationId", organizationId),
    )
    .take(CASCADE_LIMIT + 1);
  return {
    tooMany: rows.length > CASCADE_LIMIT,
    fundraisers: rows.filter(
      (fundraiser) =>
        CASCADE_STATUSES.has(fundraiser.status) &&
        !isFundraiserSuspended(fundraiser),
    ),
  };
}

/** How many fundraisers one suspension took down that are still down. */
async function countTakenDown(
  ctx: QueryCtx,
  suspensionId: Id<"organizationSuspensions">,
): Promise<number> {
  const rows = await ctx.db
    .query("fundraiserSuspensions")
    .withIndex("by_organizationSuspensionId_and_status", (q) =>
      q.eq("organizationSuspensionId", suspensionId).eq("status", "ACTIVE"),
    )
    .take(CASCADE_LIMIT);
  return rows.length;
}

// ---- Staff decisions --------------------------------------------------

/**
 * Takes an organization off the public site. The reason is shown to its team,
 * so it is written for them. With `includeFundraisers` its fundraisers come
 * down too and their payouts are held. Any open reports on it are closed as
 * handled.
 */
export const suspend = mutation({
  args: {
    organizationId: v.id("organizations"),
    reason: v.string(),
    includeFundraisers: v.boolean(),
  },
  returns: v.object({ fundraisersSuspended: v.number() }),
  handler: async (ctx, args) => {
    const staff = await requireStaff(ctx);

    const organization = await ctx.db.get(args.organizationId);
    if (!organization) throw new ConvexError("Organization not found.");
    if (await isPartOfOrganization(ctx, staff._id, organization)) {
      throw new ConvexError(NOT_YOUR_DECISION);
    }
    if (organization.isSuspended === true) {
      throw new ConvexError("This organization is already suspended.");
    }

    const reason = cleanNote(args.reason);
    if (!reason || reason.length < MIN_REJECTION_REASON_LENGTH) {
      throw new ConvexError(
        "Write why it is being suspended, for the organization's team (at least 10 characters).",
      );
    }

    let targets: Doc<"fundraisers">[] = [];
    if (args.includeFundraisers) {
      const found = await fundraisersToTakeDown(ctx, organization._id);
      if (found.tooMany) {
        throw new ConvexError(
          `This organization has more than ${CASCADE_LIMIT} fundraisers, too many to suspend in one go. Suspend it without its fundraisers, then deal with those one at a time.`,
        );
      }
      targets = found.fundraisers;
    }

    const suspensionId = await ctx.db.insert("organizationSuspensions", {
      organizationId: organization._id,
      status: "ACTIVE",
      reason,
      includedFundraisers: args.includeFundraisers,
      placedBy: staff._id,
      placedAt: Date.now(),
    });
    await ctx.db.patch(organization._id, { isSuspended: true });

    for (const fundraiser of targets) {
      await suspendFundraiser(ctx, {
        fundraiser,
        staffId: staff._id,
        reason: `The organization it belongs to was suspended: ${reason}`,
        holdPayouts: true,
        organizationSuspensionId: suspensionId,
      });
    }

    await resolveOpenOrganizationReports(
      ctx,
      organization._id,
      "ACTIONED",
      staff._id,
      "The organization was suspended.",
    );
    await logAction(ctx, {
      actorId: staff._id,
      action: "ORGANIZATION_SUSPENDED",
      organizationId: organization._id,
      statusBefore: "NOT_SUSPENDED",
      statusAfter: "SUSPENDED",
      note: reason,
    });
    return { fundraisersSuspended: targets.length };
  },
});

/**
 * Puts a suspended organization back on the public site, with a note, and puts
 * back the fundraisers its suspension took down (not ones suspended on their
 * own). Payout holds stay until an admin releases them; the answer says how
 * many fundraisers are still held.
 */
export const lift = mutation({
  args: { organizationId: v.id("organizations"), note: v.string() },
  returns: v.object({
    fundraisersReinstated: v.number(),
    payoutsStillOnHold: v.number(),
  }),
  handler: async (ctx, args) => {
    const staff = await requireStaff(ctx);

    const organization = await ctx.db.get(args.organizationId);
    if (!organization) throw new ConvexError("Organization not found.");
    if (await isPartOfOrganization(ctx, staff._id, organization)) {
      throw new ConvexError(NOT_YOUR_DECISION);
    }
    if (organization.isSuspended !== true) {
      throw new ConvexError("This organization isn't suspended.");
    }

    const note = cleanNote(args.note);
    if (!note || note.length < MIN_REJECTION_REASON_LENGTH) {
      throw new ConvexError(
        "Record why it is being put back (at least 10 characters).",
      );
    }

    await ctx.db.patch(organization._id, { isSuspended: false });
    const now = Date.now();
    const active = await ctx.db
      .query("organizationSuspensions")
      .withIndex("by_organizationId_and_status", (q) =>
        q.eq("organizationId", organization._id).eq("status", "ACTIVE"),
      )
      .take(HISTORY_LIMIT);

    let fundraisersReinstated = 0;
    let payoutsStillOnHold = 0;
    for (const suspension of active) {
      await ctx.db.patch(suspension._id, {
        status: "LIFTED",
        liftedBy: staff._id,
        liftedAt: now,
        liftNote: note,
      });

      const takenDown = await ctx.db
        .query("fundraiserSuspensions")
        .withIndex("by_organizationSuspensionId_and_status", (q) =>
          q
            .eq("organizationSuspensionId", suspension._id)
            .eq("status", "ACTIVE"),
        )
        .take(CASCADE_LIMIT);
      for (const record of takenDown) {
        const fundraiser = await ctx.db.get(record.fundraiserId);
        if (fundraiser && isFundraiserSuspended(fundraiser)) {
          const result = await reinstateFundraiser(ctx, {
            fundraiser,
            staffId: staff._id,
            note: `Its organization's suspension was lifted: ${note}`,
          });
          fundraisersReinstated += 1;
          if (result.payoutsOnHold) payoutsStillOnHold += 1;
        } else {
          // Nothing to put back (it was deleted, or reinstated already), but
          // the record shouldn't stay active.
          await ctx.db.patch(record._id, {
            status: "LIFTED",
            liftedBy: staff._id,
            liftedAt: now,
            liftNote: note,
          });
        }
      }
    }

    await logAction(ctx, {
      actorId: staff._id,
      action: "ORGANIZATION_REINSTATED",
      organizationId: organization._id,
      statusBefore: "SUSPENDED",
      statusAfter: "NOT_SUSPENDED",
      note,
    });
    return { fundraisersReinstated, payoutsStillOnHold };
  },
});

// ---- Staff lists ------------------------------------------------------

/** The organizations that are suspended now, the one suspended longest first. */
export const listSuspended = query({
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
      reason: v.string(),
      placedAt: v.number(),
      placedByName: v.string(),
      includedFundraisers: v.boolean(),
      fundraisersSuspended: v.number(),
    }),
  ),
  handler: async (ctx) => {
    const staff = await getStaffUser(ctx);
    if (!staff) return [];

    const active = await ctx.db
      .query("organizationSuspensions")
      .withIndex("by_status_and_placedAt", (q) => q.eq("status", "ACTIVE"))
      .order("asc")
      .take(QUEUE_LIMIT);

    const rows = [];
    for (const suspension of active) {
      const organization = await ctx.db.get(suspension.organizationId);
      if (!organization) continue;
      const owner = await ctx.db.get(organization.createdBy);
      rows.push({
        organizationId: organization._id,
        name: organization.name,
        verificationStatus: organization.verificationStatus,
        ownerName: owner?.displayName ?? null,
        reason: suspension.reason,
        placedAt: suspension.placedAt,
        placedByName: await nameOf(ctx, suspension.placedBy),
        includedFundraisers: suspension.includedFundraisers,
        fundraisersSuspended: await countTakenDown(ctx, suspension._id),
      });
    }
    return rows;
  },
});

// ---- The review page --------------------------------------------------

/**
 * What staff need to suspend or put back one organization: its suspension now
 * (why, who, when, and how many fundraisers it took down), earlier ones, and
 * how many fundraisers suspending it would take down. `canDecide` is false for
 * staff who belong to the organization. Null for everyone but staff.
 */
export const getForStaff = query({
  // A string, not an id: the page takes it from the address bar, and a
  // mistyped address should read as "not found" rather than fail validation.
  args: { organizationId: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      canDecide: v.boolean(),
      current: v.union(
        v.null(),
        v.object({
          reason: v.union(v.string(), v.null()),
          placedAt: v.union(v.number(), v.null()),
          placedByName: v.union(v.string(), v.null()),
          includedFundraisers: v.boolean(),
          fundraisersSuspended: v.number(),
        }),
      ),
      earlier: v.array(
        v.object({
          reason: v.string(),
          placedAt: v.number(),
          placedByName: v.string(),
          includedFundraisers: v.boolean(),
          liftedAt: v.union(v.number(), v.null()),
          liftedByName: v.union(v.string(), v.null()),
          liftNote: v.union(v.string(), v.null()),
        }),
      ),
      // What suspending it now would take down.
      fundraisersAtStake: v.number(),
      tooManyFundraisers: v.boolean(),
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

    const active = await ctx.db
      .query("organizationSuspensions")
      .withIndex("by_organizationId_and_status", (q) =>
        q.eq("organizationId", organization._id).eq("status", "ACTIVE"),
      )
      .order("desc")
      .first();
    const lifted = await ctx.db
      .query("organizationSuspensions")
      .withIndex("by_organizationId_and_status", (q) =>
        q.eq("organizationId", organization._id).eq("status", "LIFTED"),
      )
      .order("desc")
      .take(HISTORY_LIMIT);

    const suspended = organization.isSuspended === true;
    const atStake = suspended
      ? { fundraisers: [], tooMany: false }
      : await fundraisersToTakeDown(ctx, organization._id);

    return {
      canDecide: !(await isPartOfOrganization(ctx, staff._id, organization)),
      // Flagged without a record (it shouldn't happen) still reads as
      // suspended, so staff can put it back.
      current: suspended
        ? {
            reason: active?.reason ?? null,
            placedAt: active?.placedAt ?? null,
            placedByName: active ? await nameOf(ctx, active.placedBy) : null,
            includedFundraisers: active?.includedFundraisers ?? false,
            fundraisersSuspended: active
              ? await countTakenDown(ctx, active._id)
              : 0,
          }
        : null,
      earlier: await Promise.all(
        lifted.map(async (suspension) => ({
          reason: suspension.reason,
          placedAt: suspension.placedAt,
          placedByName: await nameOf(ctx, suspension.placedBy),
          includedFundraisers: suspension.includedFundraisers,
          liftedAt: suspension.liftedAt ?? null,
          liftedByName: suspension.liftedBy
            ? await nameOf(ctx, suspension.liftedBy)
            : null,
          liftNote: suspension.liftNote ?? null,
        })),
      ),
      fundraisersAtStake: atStake.fundraisers.length,
      tooManyFundraisers: atStake.tooMany,
    };
  },
});

// ---- What the team sees -----------------------------------------------

/**
 * Why an organization is suspended, for the people in it and for staff. Null
 * for everyone else, and for an organization that isn't suspended. The reason
 * is null for one flagged without a record.
 */
export const mySuspension = query({
  args: { organizationId: v.id("organizations") },
  returns: v.union(
    v.null(),
    v.object({
      reason: v.union(v.string(), v.null()),
      placedAt: v.union(v.number(), v.null()),
      includedFundraisers: v.boolean(),
    }),
  ),
  handler: async (ctx, args) => {
    const user = await getCurrentUserDoc(ctx);
    if (!user) return null;

    const organization = await ctx.db.get(args.organizationId);
    if (!organization || organization.isSuspended !== true) return null;

    if (
      !(await isPartOfOrganization(ctx, user._id, organization)) &&
      !(await isActiveStaff(ctx, user))
    ) {
      return null;
    }

    const suspension = await ctx.db
      .query("organizationSuspensions")
      .withIndex("by_organizationId_and_status", (q) =>
        q.eq("organizationId", organization._id).eq("status", "ACTIVE"),
      )
      .order("desc")
      .first();
    return {
      reason: suspension?.reason ?? null,
      placedAt: suspension?.placedAt ?? null,
      includedFundraisers: suspension?.includedFundraisers ?? false,
    };
  },
});
