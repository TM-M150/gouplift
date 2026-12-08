import { authComponent } from "../auth";

/** A query, mutation or action: wherever better-auth can say who is signed in. */
type AuthCtx = Parameters<typeof authComponent.safeGetAuthUser>[0];

/**
 * Who is signed in, counting only people who have confirmed their phone number
 * with a code. Anyone who hasn't is treated as signed out: they can read what a
 * visitor can read and do nothing else, until they confirm it.
 *
 * Every server function that asks "who is this?" goes through here rather than
 * asking better-auth directly (convex/phoneConfirmedGuard.test.ts fails on one
 * that doesn't). The check is made on the stored account each time, not on the
 * sign-in token, so confirming a number takes effect at once and nothing a
 * browser sends can skip it.
 *
 * It fails closed: an account that says anything other than "confirmed", or has
 * no such field at all (older accounts), counts as unconfirmed.
 */
export async function safeGetConfirmedAuthUser(ctx: AuthCtx) {
  const authUser = await authComponent.safeGetAuthUser(ctx);
  return authUser?.phoneNumberVerified === true ? authUser : null;
}
