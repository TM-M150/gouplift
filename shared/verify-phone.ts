import { safeNextPath, AFTER_SIGN_IN_DEFAULT } from "./safe-redirect";

// The page that confirms a phone number with a code, and how people get to it
// and back. Nobody is held there: it is where the fundraiser form sends someone
// who hasn't confirmed a number yet, and they come back to the form after.

export const VERIFY_PHONE_PATH = "/verify-phone";

/** The confirm-your-number page, set to return to `next` afterwards. */
export function verifyPhoneHref(next: string | null | undefined): string {
  const safe = safeNextPath(next, "");
  return safe
    ? `${VERIFY_PHONE_PATH}?next=${encodeURIComponent(safe)}`
    : VERIFY_PHONE_PATH;
}

/** Where to go once the number is confirmed. */
export function afterConfirmationPath(next: string | null | undefined): string {
  return safeNextPath(next, AFTER_SIGN_IN_DEFAULT);
}
