// The Terms of Use and Privacy Policy people tick to accept. Both documents
// carry the same "last updated" date, so one version names them together.
// Change both constants whenever either document changes in a way people
// should agree to again; the pages read LEGAL_UPDATED, so they follow.

/** Saved with every acceptance, so we can show which text was agreed to. */
export const LEGAL_VERSION = "2026-12-27";

/** The same date as the pages show it. */
export const LEGAL_UPDATED = "27 December 2026";

/** What the Convex functions say when the box wasn't ticked. */
export const LEGAL_ACCEPT_REQUIRED_MESSAGE =
  "Please agree to the Terms of Use and Privacy Policy to continue.";

/** What a checkbox on the sign-up form says when it is left empty. */
export const LEGAL_ACCEPT_SIGN_UP_MESSAGE =
  "Please agree to the Terms of Use and Privacy Policy to create an account.";

/** Is this a record of someone accepting the version that is current now? */
export function acceptedCurrentLegal(
  record: { legalAcceptedVersion?: string } | null | undefined,
): boolean {
  return record?.legalAcceptedVersion === LEGAL_VERSION;
}
