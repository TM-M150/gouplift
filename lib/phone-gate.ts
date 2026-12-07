import { safeNextPath, AFTER_SIGN_IN_DEFAULT } from "./safe-redirect";

// Until someone has confirmed their phone number with a code, GoUplift shows
// them one page: the one that asks for it. The server holds the same line (an
// unconfirmed account counts as signed out on every function), so this is only
// the page-side half: it takes people where they can fix it, rather than
// leaving them on pages that show them nothing.

export const VERIFY_PHONE_PATH = "/verify-phone";

/** Pages anyone can open, confirmed or not: signing in and out, the law, help. */
const OPEN_PATHS = [
  VERIFY_PHONE_PATH,
  "/sign-in",
  "/sign-up",
  "/forgot-password",
  "/reset-password",
  "/email-confirmed",
  "/terms",
  "/privacy",
  "/help",
  "/trust",
  // Links in emails that work without an account.
  "/unsubscribe",
  // Pages on other people's websites, which can't be sent anywhere.
  "/embed",
];

export function isOpenToUnconfirmed(pathname: string): boolean {
  return OPEN_PATHS.some(
    (open) => pathname === open || pathname.startsWith(`${open}/`),
  );
}

/** Whether a signed-in account still has to confirm its number. */
export function needsPhoneConfirmation(
  user: { phoneNumberVerified?: boolean | null } | null | undefined,
): boolean {
  return !!user && user.phoneNumberVerified !== true;
}

/** The confirm-your-number page, set to return to `next` afterwards. */
export function verifyPhoneHref(next: string | null | undefined): string {
  const safe = safeNextPath(next, "");
  return safe
    ? `${VERIFY_PHONE_PATH}?next=${encodeURIComponent(safe)}`
    : VERIFY_PHONE_PATH;
}

/**
 * Where to send someone who is on `pathname` and hasn't confirmed their number,
 * or null to leave them be (they're signed out, confirmed, or on an open page).
 */
export function phoneGateRedirect(input: {
  pathname: string;
  /** Query string and hash of the current page, as the browser has them. */
  rest?: string;
  user: { phoneNumberVerified?: boolean | null } | null | undefined;
}): string | null {
  if (!needsPhoneConfirmation(input.user)) return null;
  if (isOpenToUnconfirmed(input.pathname)) return null;
  return verifyPhoneHref(`${input.pathname}${input.rest ?? ""}`);
}

/** Where to go once the number is confirmed. */
export function afterConfirmationPath(next: string | null | undefined): string {
  return safeNextPath(next, AFTER_SIGN_IN_DEFAULT);
}
