import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";

// Open reports on one organization closed at once.
const RESOLVE_LIMIT = 200;

/**
 * Closes the open reports on an organization, saying who did it and what they
 * said. Says how many it closed. Shared by the staff decisions on reports
 * (organizationReports.ts) and by suspending the organization
 * (organizationSuspensions.ts), which closes them as handled.
 */
export async function resolveOpenOrganizationReports(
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
