import { ConvexError } from "convex/values";
import {
  LEGAL_ACCEPT_REQUIRED_MESSAGE,
  LEGAL_VERSION,
  OTHERS_CONSENT_REQUIRED_MESSAGE,
  needsOthersConsent,
} from "@gouplift/shared/legal";

/**
 * Turns the person away unless they ticked the box agreeing to the Terms of Use
 * and Privacy Policy. The page asks for the tick, but this is the check that
 * counts: a script can skip the page. A ConvexError, so the message reaches the
 * person as written instead of "Server Error".
 */
export function requireLegalAcceptance(accepted: boolean | undefined): void {
  if (accepted !== true) {
    throw new ConvexError(LEGAL_ACCEPT_REQUIRED_MESSAGE);
  }
}

/**
 * What to save on a record when someone accepts now. The time and version are
 * ours, never the caller's, so they can't be back-dated or made up.
 */
export function legalAcceptance(now: number): {
  legalAcceptedAt: number;
  legalVersion: string;
} {
  return { legalAcceptedAt: now, legalVersion: LEGAL_VERSION };
}

/**
 * For a fundraiser for someone else, turns the organizer away unless they
 * confirmed they have that person's consent. Any other kind of fundraiser needs
 * no confirmation. Like the Terms box, the page asks but this is the check that
 * counts.
 */
export function requireOthersConsent(
  beneficiaryType: string,
  confirmed: boolean | undefined,
): void {
  if (needsOthersConsent(beneficiaryType) && confirmed !== true) {
    throw new ConvexError(OTHERS_CONSENT_REQUIRED_MESSAGE);
  }
}
