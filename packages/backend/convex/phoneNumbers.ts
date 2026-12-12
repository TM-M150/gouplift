import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, internalQuery } from "./_generated/server";
import { createAuth } from "./auth";
import {
  readHolder,
  releaseNumber,
  runPhoneRelease,
  type NumberHolder,
} from "./lib/phoneRelease";

const PAGE_SIZE = 500;

/** One page of the accounts that have a phone number saved (ids only). */
export const listAccountsWithNumbers = internalQuery({
  args: { cursor: v.union(v.string(), v.null()) },
  returns: v.object({
    page: v.array(v.string()),
    isDone: v.boolean(),
    continueCursor: v.string(),
  }),
  handler: async (ctx, args) => {
    const result = await ctx.db
      .query("users")
      .paginate({ numItems: PAGE_SIZE, cursor: args.cursor });
    return {
      page: result.page.flatMap((user) =>
        user.phoneNumber ? [user.authUserId] : [],
      ),
      isDone: result.isDone,
      continueCursor: result.continueCursor,
    };
  },
});

/**
 * Clears every phone number that nobody has confirmed with a code, so its real
 * owner can confirm it. Numbers that are confirmed are left alone. See
 * lib/phoneRelease.ts for why.
 *
 * It changes nothing unless told to:
 *
 *   npx convex run phoneNumbers:releaseUnconfirmedNumbers
 *   npx convex run phoneNumbers:releaseUnconfirmedNumbers '{"apply": true}'
 *
 * Run it after deploying the code that sends confirmation codes. Run the first
 * and read the result, then the second. Safe to run again.
 */
export const releaseUnconfirmedNumbers = internalAction({
  args: { apply: v.optional(v.boolean()) },
  returns: v.object({
    applied: v.boolean(),
    checked: v.number(),
    confirmed: v.number(),
    toRelease: v.number(),
    released: v.number(),
    failed: v.array(v.string()),
  }),
  handler: async (ctx, args) => {
    // Read and written through better-auth's own storage, so the copy of the
    // number on the profile is kept in step.
    const { internalAdapter, adapter } = await createAuth(ctx).$context;

    const summary = await runPhoneRelease(
      {
        listHolders: async () => {
          const ids: string[] = [];
          let cursor: string | null = null;
          for (;;) {
            const page: {
              page: string[];
              isDone: boolean;
              continueCursor: string;
            } = await ctx.runQuery(
              internal.phoneNumbers.listAccountsWithNumbers,
              { cursor },
            );
            ids.push(...page.page);
            if (page.isDone) break;
            cursor = page.continueCursor;
          }

          const holders: NumberHolder[] = [];
          for (const authUserId of ids) {
            const holder = await readHolder(internalAdapter, authUserId);
            if (holder) holders.push(holder);
          }
          return holders;
        },
        release: (authUserId) => releaseNumber(adapter, authUserId),
      },
      { apply: args.apply ?? false },
    );

    console.log("Phone number release", {
      ...summary,
      failed: summary.failed.length,
    });
    return summary;
  },
});
