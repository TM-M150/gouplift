// The Terms of Use and Privacy Policy people tick to accept. Both documents
// carry the same "last updated" date, so one version names them together.
// Change both constants whenever either document changes in a way people
// should agree to again; the pages read LEGAL_UPDATED, so they follow.

/** Saved with every acceptance, so we can show which text was agreed to. */
export const LEGAL_VERSION = "2027-01-02";

/** The same date as the pages show it. */
export const LEGAL_UPDATED = "2 January 2027";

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

/**
 * What the Convex functions say when someone raising money for another person
 * hasn't confirmed they have that person's consent.
 */
export const OTHERS_CONSENT_REQUIRED_MESSAGE =
  "Please confirm you have the consent of the person you are raising money for.";

/**
 * Does a fundraiser with this kind of beneficiary need the organiser to
 * confirm they have someone else's consent? Only one for another person does:
 * "myself" is their own information, and an organisation's isn't a person's
 * (the Terms still cover anyone named in the story). The page and the server
 * both ask this, so they can't disagree.
 */
export function needsOthersConsent(beneficiaryType: string): boolean {
  return beneficiaryType === "SOMEONE_ELSE";
}
