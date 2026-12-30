// The password reset link: how long it works, how soon another can be asked
// for, and what to tell the person when something goes wrong. The server's
// settings and the pages' words both come from here, so they can't drift apart.

/** How long a reset link works. Passed to the sign-in system as seconds. */
export const PASSWORD_RESET_LINK_MINUTES = 60;

/** The same, in words, for the email and the "check your email" page. */
export const PASSWORD_RESET_LINK_LIFETIME = "1 hour";

/** How long the page makes someone wait before it sends another link. */
export const PASSWORD_RESET_RESEND_SECONDS = 60;

/**
 * Shown when the request itself failed (no connection, the email service is
 * down, too many tries). Never shown just because an address has no account:
 * the page says the same thing either way, so it can't be used to find out
 * who is registered.
 */
export const PASSWORD_RESET_REQUEST_FAILED_MESSAGE =
  "We couldn't send the link. Check your connection and try again in a few minutes.";

/** Shown when the new password couldn't be saved and the server said nothing useful. */
export const PASSWORD_RESET_SAVE_FAILED_MESSAGE =
  "We couldn't save your new password. Check your connection and try again.";

export interface PasswordResetFailure {
  /** What to tell the person. */
  message: string;
  /**
   * The link itself is no good (expired, already used, or never ours), so
   * another password won't help: they need a new link.
   */
  linkExpired: boolean;
}

/**
 * Turns what the sign-in system answers when a new password is refused into
 * words. Only the link problem gets its own words; anything else keeps the
 * server's own message, such as one about the password's length.
 */
export function passwordResetFailure(
  failure: { code?: string | null; message?: string | null } | null | undefined,
): PasswordResetFailure {
  if (failure?.code === "INVALID_TOKEN") {
    return {
      message: `This link has expired or was already used. A reset link works once, for ${PASSWORD_RESET_LINK_LIFETIME}.`,
      linkExpired: true,
    };
  }
  return {
    message: failure?.message || PASSWORD_RESET_SAVE_FAILED_MESSAGE,
    linkExpired: false,
  };
}
