import { normalizeKenyanMobile } from "./kyc";

// The phone number on a GoUplift account. It has to be a Kenyan mobile number,
// and it is kept as +254XXXXXXXXX whichever way it was typed, so the number
// someone signs in with always matches the number stored.
//
// What counts as a Kenyan mobile number is decided in one place,
// normalizeKenyanMobile (packages/shared/src/kyc.ts), which payouts and identity checks use
// too: 07XX and 01XX numbers, with or without the +254 or 254 in front, and
// with or without spaces, dashes or brackets.

export { normalizeKenyanMobile };

export const KENYAN_MOBILE_MESSAGE =
  "Enter a Kenyan mobile number, like 0712 345 678.";

export const SIGN_IN_IDENTIFIER_MESSAGE =
  "Enter your email address or a Kenyan mobile number, like 0712 345 678.";

/** What someone typed in the "email or phone number" box, worked out. */
export type SignInIdentifier =
  { kind: "email"; email: string } | { kind: "phone"; phoneNumber: string };

/**
 * An email address, or a Kenyan mobile number as +254XXXXXXXXX. Null when it is
 * neither, so a number from another country is turned away before it is sent.
 */
export function parseSignInIdentifier(input: string): SignInIdentifier | null {
  const value = input.trim();
  if (value.includes("@")) return { kind: "email", email: value };
  const phoneNumber = normalizeKenyanMobile(value);
  return phoneNumber ? { kind: "phone", phoneNumber } : null;
}

/** "+254712345678" as "+254 712 345 678", for showing back to someone. */
export function formatKenyanMobile(phoneNumber: string): string {
  const match = /^\+254(\d{3})(\d{3})(\d{3})$/.exec(phoneNumber);
  return match ? `+254 ${match[1]} ${match[2]} ${match[3]}` : phoneNumber;
}

/**
 * Said when someone signs in by phone with a number that was never confirmed
 * (an account made before numbers were confirmed by code).
 */
export const NOT_CONFIRMED_SIGN_IN_MESSAGE =
  "That phone number hasn't been confirmed, so it can't be used to sign in yet. Sign in with your email address instead.";

/** The code better-auth gives for that case. */
export const PHONE_NOT_CONFIRMED_CODE = "PHONE_NUMBER_NOT_VERIFIED";

/** Digits in a confirmation code. */
export const PHONE_CODE_LENGTH = 6;
/** How long a code works, in minutes. The text message says so. */
export const PHONE_CODE_MINUTES = 5;
/** The wait before a new code can be asked for, in seconds. */
export const PHONE_RESEND_SECONDS = 60;

/**
 * What to tell someone whose code was turned down. better-auth's own wording
 * ("Invalid OTP") means nothing to most people, so the ones that can happen are
 * said plainly. Anything else (a number already taken, too many requests) comes
 * with its own message, which is kept.
 */
export function codeFailureMessage(
  failure: { code?: string | null; message?: string | null } | null | undefined,
): string {
  switch (failure?.code) {
    case "INVALID_OTP":
      return "That code isn't right. Check the text message and try again.";
    case "OTP_EXPIRED":
    case "OTP_NOT_FOUND":
      return "That code has run out. Send a new code and use the latest text.";
    case "TOO_MANY_ATTEMPTS":
      return "Too many wrong tries. Send a new code and use the latest text.";
    default:
      return failure?.message || "That code didn't work. Please try again.";
  }
}

/** What the server says when someone without a confirmed number starts a fundraiser. */
export const FUNDRAISER_NEEDS_PHONE_MESSAGE =
  "Confirm your phone number first. We'll text you a code, then you can publish your fundraiser.";
