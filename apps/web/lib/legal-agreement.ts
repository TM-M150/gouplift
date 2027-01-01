// The sign-up page has the box for agreeing to the Terms of Use and Privacy
// Policy, but the account only exists once sign-up (or Google) has finished,
// and for Google that is on another page after a trip to Google. So the page
// notes "this person just ticked the box" in this tab's session storage, and
// LegalAgreementRecorder tells the server once they are signed in. Storage can
// be missing or blocked, so every use is allowed to fail; the donate and
// create-fundraiser steps ask for the tick again anyway.

const KEY = "gouplift:legal-agreed";

// Long enough for sign-up or a trip to Google; short enough that a tick which
// was never followed by an account can't be pinned on someone who signs in
// later in the same tab.
export const AGREEMENT_MAX_AGE_MS = 10 * 60 * 1000;

/** Notes that the box was just ticked on the sign-up page. */
export function rememberLegalAgreement(now: number = Date.now()): void {
  try {
    window.sessionStorage.setItem(KEY, String(now));
  } catch {
    // Storage is blocked or full. Nothing is lost but the early record.
  }
}

/** Drops the note, because it was used, or sign-up didn't go ahead. */
export function forgetLegalAgreement(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to do.
  }
}

/** Reads a saved note: is it a recent time? Anything else counts as no note. */
export function isFreshAgreement(
  raw: string | null,
  now: number = Date.now(),
): boolean {
  if (!raw) return false;
  const at = Number(raw);
  if (!Number.isFinite(at)) return false;
  const age = now - at;
  return age >= 0 && age <= AGREEMENT_MAX_AGE_MS;
}

/** Is there a recent note that the box was ticked? */
export function hasRememberedLegalAgreement(): boolean {
  try {
    return isFreshAgreement(window.sessionStorage.getItem(KEY));
  } catch {
    return false;
  }
}
