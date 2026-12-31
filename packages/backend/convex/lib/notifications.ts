import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import type { NotificationKind } from "./notificationEmail";

/**
 * Queues the email that tells someone how a decision turned out, and starts
 * sending it. Call it from the mutation that makes the decision, after the
 * decision is written: it is part of the same transaction, so the email exists
 * exactly when the decision does, and sending happens afterwards where a
 * problem with email can't undo or hold up the decision.
 *
 * One email for each person, however many times they appear in `recipients`.
 */
export async function queueNotification(
  ctx: MutationCtx,
  input: {
    kind: NotificationKind;
    recipients: readonly Id<"users">[];
    about: {
      kycSubmissionId?: Id<"kycSubmissions">;
      organizationId?: Id<"organizations">;
      payoutAccountId?: Id<"payoutAccounts">;
      payoutId?: Id<"payouts">;
      donationId?: Id<"donations">;
    };
  },
): Promise<void> {
  const now = Date.now();
  for (const recipientUserId of new Set(input.recipients)) {
    const notificationId = await ctx.db.insert("notificationEmails", {
      recipientUserId,
      kind: input.kind,
      ...input.about,
      status: "PENDING",
      attempts: 0,
      generation: 0,
      createdAt: now,
    });
    await ctx.scheduler.runAfter(0, internal.notificationEmails.send, {
      notificationId,
    });
  }
}

/** The people who run an organization, who are told what happens to it. */
export async function organizationOwnerIds(
  ctx: MutationCtx,
  organizationId: Id<"organizations">,
): Promise<Id<"users">[]> {
  const members = await ctx.db
    .query("organizationMembers")
    .withIndex("by_organizationId", (q) =>
      q.eq("organizationId", organizationId),
    )
    .take(200);
  return members.filter((m) => m.role === "OWNER").map((m) => m.userId);
}
