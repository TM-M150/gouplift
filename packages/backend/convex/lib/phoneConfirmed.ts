import { ConvexError } from "convex/values";
import { FUNDRAISER_NEEDS_PHONE_MESSAGE } from "@gouplift/shared/phone";

/**
 * Stops anyone who hasn't confirmed their phone number with a code. Used where
 * a person starts a fundraiser, so the number we hold for them (and for payouts
 * later) is one they have proved is theirs. Everything else on GoUplift works
 * without it.
 *
 * It fails closed: an account that says anything other than "confirmed", or has
 * no such field at all (older accounts), counts as not confirmed. The answer is
 * read from the stored account each time, not from the sign-in token, so
 * confirming a number takes effect at once and nothing a browser sends can skip
 * it.
 */
export function requireConfirmedPhone(authUser: {
  phoneNumberVerified?: boolean | null;
}): void {
  if (authUser.phoneNumberVerified !== true) {
    throw new ConvexError(FUNDRAISER_NEEDS_PHONE_MESSAGE);
  }
}
