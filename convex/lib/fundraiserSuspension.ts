import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { logAction } from "./adminAudit";
import { getActivePayoutHold } from "./payoutEligibility";
import { placePayoutHoldFor } from "./payoutHold";

// What suspending and reinstating a fundraiser do to the database, shared by
// the staff action on one fundraiser (fundraiserReports.ts) and by suspending
// the organization it belongs to (organizationSuspensions.ts), so both leave
// the same records. The callers have already checked who may do this, that the
// reason or note is a proper one, and that the fundraiser is (or isn't)
// suspended already.

// Active suspensions on one fundraiser lifted at once.
const LIFT_LIMIT = 200;

/**
 * Takes the fundraiser off the public site, writes why, holds its payouts when
 * asked (unless they are held already) and records it in the audit log. Says
 * whether payouts are on hold afterwards.
 */
export async function suspendFundraiser(
  ctx: MutationCtx,
  input: {
    fundraiser: Doc<"fundraisers">;
    staffId: Id<"users">;
    /** Shown to the organizer. */
    reason: string;
    holdPayouts: boolean;
    /** Set when it is suspended because its organization was. */
    organizationSuspensionId?: Id<"organizationSuspensions">;
  },
): Promise<{ payoutsOnHold: boolean }> {
  const { fundraiser, staffId, reason } = input;
  const now = Date.now();

  await ctx.db.patch(fundraiser._id, { isFlagged: true, updatedAt: now });
  await ctx.db.insert("fundraiserSuspensions", {
    fundraiserId: fundraiser._id,
    status: "ACTIVE",
    reason,
    placedBy: staffId,
    placedAt: now,
    organizationSuspensionId: input.organizationSuspensionId,
  });

  let payoutsOnHold = (await getActivePayoutHold(ctx, fundraiser._id)) !== null;
  if (input.holdPayouts && !payoutsOnHold) {
    await placePayoutHoldFor(ctx, {
      fundraiserId: fundraiser._id,
      staffId,
      reason: `Fundraiser suspended: ${reason}`,
    });
    payoutsOnHold = true;
  }

  await logAction(ctx, {
    actorId: staffId,
    action: "FUNDRAISER_SUSPENDED",
    fundraiserId: fundraiser._id,
    statusBefore: "NOT_SUSPENDED",
    statusAfter: "SUSPENDED",
    note: reason,
  });
  return { payoutsOnHold };
}

/**
 * Puts the fundraiser back on the public site and closes its active
 * suspensions with the note. A payout hold stays: releasing it is an admin's
 * decision. Says whether payouts are still on hold.
 */
export async function reinstateFundraiser(
  ctx: MutationCtx,
  input: {
    fundraiser: Doc<"fundraisers">;
    staffId: Id<"users">;
    note: string;
  },
): Promise<{ payoutsOnHold: boolean }> {
  const { fundraiser, staffId, note } = input;
  const now = Date.now();

  await ctx.db.patch(fundraiser._id, { isFlagged: false, updatedAt: now });
  const active = await ctx.db
    .query("fundraiserSuspensions")
    .withIndex("by_fundraiserId_and_status", (q) =>
      q.eq("fundraiserId", fundraiser._id).eq("status", "ACTIVE"),
    )
    .take(LIFT_LIMIT);
  for (const suspension of active) {
    await ctx.db.patch(suspension._id, {
      status: "LIFTED",
      liftedBy: staffId,
      liftedAt: now,
      liftNote: note,
    });
  }

  await logAction(ctx, {
    actorId: staffId,
    action: "FUNDRAISER_REINSTATED",
    fundraiserId: fundraiser._id,
    statusBefore: "SUSPENDED",
    statusAfter: "NOT_SUSPENDED",
    note,
  });
  return {
    payoutsOnHold: (await getActivePayoutHold(ctx, fundraiser._id)) !== null,
  };
}
