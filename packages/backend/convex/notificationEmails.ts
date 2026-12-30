import type { FunctionArgs } from "convex/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
  internalAction,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import {
  EMAIL_RETRY_DELAYS_MS,
  MAX_EMAIL_ATTEMPTS,
  sendEmail,
} from "./lib/email";
import {
  buildNotificationEmail,
  describePayoutAccount,
  type NotificationEmailData,
} from "./lib/notificationEmail";
import { isPlausibleEmail } from "./lib/receiptEmail";
import { SITE_URL } from "@gouplift/shared/site";

// The emails that tell someone how a review or a payout turned out. Queued by
// the mutations that make those decisions (lib/notifications.ts) and sent and
// retried the way receipts are (receipts.ts): a step of its own, so a problem
// with email never holds up or undoes the decision, and every step safe to
// repeat. The address and the words are worked out here, when it is sent, from
// what is true then, so a row holds neither.

const REQUEUE_BATCH = 50;

const skippedReasonValidator = v.union(
  v.literal("NO_EMAIL"),
  v.literal("INVALID_EMAIL"),
  v.literal("NO_LONGER_APPLIES"),
);

const outcomeValidator = v.union(
  v.object({ kind: v.literal("sent"), emailId: v.optional(v.string()) }),
  v.object({ kind: v.literal("skipped"), reason: skippedReasonValidator }),
  v.object({
    kind: v.literal("failed"),
    retryable: v.boolean(),
    statusCode: v.optional(v.number()),
    error: v.string(),
  }),
);

type Job =
  | { kind: "done" }
  | { kind: "skip"; reason: Doc<"notificationEmails">["skippedReason"] }
  | {
      kind: "send";
      to: string;
      idempotencyKey: string;
      data: NotificationEmailData;
    };

const NO_LONGER_APPLIES: Job = { kind: "skip", reason: "NO_LONGER_APPLIES" };

export const getJob = internalQuery({
  args: { notificationId: v.id("notificationEmails") },
  handler: async (ctx, args): Promise<Job> => {
    const row = await ctx.db.get(args.notificationId);
    if (!row || (row.status !== "PENDING" && row.status !== "RETRYING")) {
      return { kind: "done" };
    }

    const user = await ctx.db.get(row.recipientUserId);
    const to = user?.email.trim();
    if (!user || !to) return { kind: "skip", reason: "NO_EMAIL" };
    if (!isPlausibleEmail(to)) return { kind: "skip", reason: "INVALID_EMAIL" };

    const recipientName = user.displayName;
    const idempotencyKey = `notification-${row._id}-${row.generation}`;
    const send = (data: NotificationEmailData): Job => ({
      kind: "send",
      to,
      idempotencyKey,
      data,
    });

    // Each email says what the thing is now. If it has moved on since the row
    // was made, what the email would say is no longer true, so it isn't sent.
    switch (row.kind) {
      case "KYC_APPROVED":
      case "KYC_REJECTED": {
        const submission = row.kycSubmissionId
          ? await ctx.db.get(row.kycSubmissionId)
          : null;
        const wanted = row.kind === "KYC_APPROVED" ? "APPROVED" : "REJECTED";
        if (!submission || submission.status !== wanted) {
          return NO_LONGER_APPLIES;
        }
        return send({
          kind: row.kind,
          recipientName,
          tier: submission.requestedTier === 2 ? 2 : 1,
        });
      }

      case "ORGANIZATION_VERIFIED":
      case "ORGANIZATION_REJECTED": {
        const org = row.organizationId
          ? await ctx.db.get(row.organizationId)
          : null;
        const wanted =
          row.kind === "ORGANIZATION_VERIFIED" ? "VERIFIED" : "REJECTED";
        if (!org || org.verificationStatus !== wanted) return NO_LONGER_APPLIES;
        return send({
          kind: row.kind,
          recipientName,
          organizationName: org.name,
          organizationSlug: org.slug,
        });
      }

      case "PAYOUT_ACCOUNT_VERIFIED":
      case "PAYOUT_ACCOUNT_REJECTED": {
        const account = row.payoutAccountId
          ? await ctx.db.get(row.payoutAccountId)
          : null;
        const wanted =
          row.kind === "PAYOUT_ACCOUNT_VERIFIED" ? "VERIFIED" : "REJECTED";
        if (!account || account.status !== wanted) return NO_LONGER_APPLIES;
        return send({
          kind: row.kind,
          recipientName,
          account: describePayoutAccount(account),
        });
      }

      case "PAYOUT_APPROVED":
      case "PAYOUT_REJECTED":
      case "PAYOUT_PAID":
      case "PAYOUT_FAILED": {
        const payout = row.payoutId ? await ctx.db.get(row.payoutId) : null;
        const wanted = {
          PAYOUT_APPROVED: "APPROVED",
          PAYOUT_REJECTED: "REJECTED",
          PAYOUT_PAID: "PAID",
          PAYOUT_FAILED: "FAILED",
        }[row.kind];
        if (!payout || payout.status !== wanted) return NO_LONGER_APPLIES;

        const [fundraiser, account] = await Promise.all([
          ctx.db.get(payout.fundraiserId),
          ctx.db.get(payout.payoutAccountId),
        ]);
        const common = {
          recipientName,
          fundraiserTitle: fundraiser?.title ?? "your fundraiser",
          amount: payout.amount,
          account: account
            ? describePayoutAccount(account)
            : "your payout account",
        };
        if (row.kind === "PAYOUT_PAID") {
          return send({
            kind: row.kind,
            ...common,
            transferFee: payout.transferFeeAmount ?? 0,
            reference: payout.providerReference ?? null,
            paidAt: payout.paidAt ?? row.createdAt,
          });
        }
        return send({ kind: row.kind, ...common });
      }
    }
  },
});

export const send = internalAction({
  args: { notificationId: v.id("notificationEmails") },
  handler: async (ctx, args): Promise<null> => {
    const job: Job = await ctx.runQuery(internal.notificationEmails.getJob, {
      notificationId: args.notificationId,
    });
    if (job.kind === "done") return null;

    let outcome: FunctionArgs<
      typeof internal.notificationEmails.recordAttempt
    >["outcome"];
    if (job.kind === "skip") {
      outcome = { kind: "skipped", reason: job.reason ?? "NO_LONGER_APPLIES" };
    } else {
      const siteUrl = process.env.SITE_URL || SITE_URL;
      const email = buildNotificationEmail(job.data, siteUrl);
      outcome = await sendEmail({
        to: job.to,
        subject: email.subject,
        html: email.html,
        text: email.text,
        idempotencyKey: job.idempotencyKey,
      });
    }

    await ctx.runMutation(internal.notificationEmails.recordAttempt, {
      notificationId: args.notificationId,
      outcome,
    });
    return null;
  },
});

export const recordAttempt = internalMutation({
  args: {
    notificationId: v.id("notificationEmails"),
    outcome: outcomeValidator,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.notificationId);
    if (!row) return null;
    if (
      row.status === "SENT" ||
      row.status === "FAILED" ||
      row.status === "SKIPPED"
    ) {
      return null;
    }

    const now = Date.now();
    const attempts = row.attempts + 1;
    const { outcome } = args;

    if (outcome.kind === "sent") {
      await ctx.db.patch(args.notificationId, {
        status: "SENT",
        attempts,
        lastAttemptAt: now,
        sentAt: now,
        emailId: outcome.emailId,
        lastError: undefined,
        lastStatusCode: undefined,
        nextAttemptAt: undefined,
      });
      return null;
    }

    if (outcome.kind === "skipped") {
      await ctx.db.patch(args.notificationId, {
        status: "SKIPPED",
        skippedReason: outcome.reason,
        lastAttemptAt: now,
        nextAttemptAt: undefined,
      });
      return null;
    }

    if (!outcome.retryable || attempts >= MAX_EMAIL_ATTEMPTS) {
      await ctx.db.patch(args.notificationId, {
        status: "FAILED",
        attempts,
        lastAttemptAt: now,
        lastStatusCode: outcome.statusCode,
        lastError: outcome.error,
        nextAttemptAt: undefined,
      });
      // Worth a line in the logs: someone was waiting to hear. No address.
      console.error(
        `${row.kind} email ${row._id} failed after ${attempts} attempt(s): ${outcome.error}`,
      );
      return null;
    }

    const delay = EMAIL_RETRY_DELAYS_MS[attempts - 1];
    await ctx.db.patch(args.notificationId, {
      status: "RETRYING",
      attempts,
      lastAttemptAt: now,
      lastStatusCode: outcome.statusCode,
      lastError: outcome.error,
      nextAttemptAt: now + delay,
    });
    await ctx.scheduler.runAfter(delay, internal.notificationEmails.send, {
      notificationId: args.notificationId,
    });
    return null;
  },
});

/**
 * Tries every failed email again, for after the cause is fixed (a missing API
 * key, an unverified sending domain). Run from the dashboard or the CLI:
 *
 *   npx convex run notificationEmails:requeueFailed
 *
 * Works through them in batches and carries on by itself.
 */
export const requeueFailed = internalMutation({
  args: {},
  returns: v.object({ requeued: v.number(), more: v.boolean() }),
  handler: async (ctx) => {
    const failed = await ctx.db
      .query("notificationEmails")
      .withIndex("by_status", (q) => q.eq("status", "FAILED"))
      .take(REQUEUE_BATCH);

    for (const row of failed) {
      await ctx.db.patch(row._id, {
        status: "PENDING",
        attempts: 0,
        generation: row.generation + 1,
        lastError: undefined,
        lastStatusCode: undefined,
        nextAttemptAt: undefined,
      });
      await ctx.scheduler.runAfter(0, internal.notificationEmails.send, {
        notificationId: row._id,
      });
    }

    const more = failed.length === REQUEUE_BATCH;
    if (more) {
      await ctx.scheduler.runAfter(
        0,
        internal.notificationEmails.requeueFailed,
        {},
      );
    }
    return { requeued: failed.length, more };
  },
});
