import {
  APIError,
  createAuthMiddleware,
  getSessionFromCtx,
} from "better-auth/api";
import { phoneNumber } from "better-auth/plugins";
import {
  NOT_CONFIRMED_SIGN_IN_MESSAGE,
  PHONE_CODE_LENGTH,
  PHONE_CODE_MINUTES,
  PHONE_RESEND_SECONDS,
  normalizeKenyanMobile,
} from "@gouplift/shared/phone";
import { PHONE_TAKEN_MESSAGE, invalidNumber } from "./kenyanPhone";
import { confirmationCodeMessage, type SmsOutcome } from "./sms";

// Confirming a phone number with a code sent by text.
//
// How it works. Nobody gives a number at sign-up any more: they sign up with an
// email and a password, and the app then asks for a number and texts a code to
// it. A number is saved on the account only once the right code comes back, so
// every number on an account is one its owner has proved they hold. (better-auth
// 1.7 insists on this: it refuses to save a number that hasn't been confirmed.)
// Signing in by phone then needs the same number and the password.
//
// better-auth's phone plugin brings routes GoUplift does not want, so this
// holds the door:
//
//  - Only two of its routes are open: "send a code" and "check a code", and
//    both need someone to be signed in. Anonymous, anyone could make GoUplift
//    text any number.
//  - Checking a code can only ever put the number on the signed-in account.
//    Left to itself the plugin can also sign in whoever holds a number with the
//    code alone, skipping the password; that route is closed.
//  - Its password-reset-by-phone routes are closed. Resets go by email.
//  - Texts cost money and can be used to pester people, so each is limited per
//    person, per number and across everyone.
//  - Signing in by phone can never send a text.
//
// The limits are in this file so the real sign-in setup and its tests run the
// same thing.

const SEND_CODE = "/phone-number/send-otp";
const CHECK_CODE = "/phone-number/verify";
const PHONE_ROUTES = "/phone-number/";
const EMAIL_SIGN_UP = "/sign-up/email";
const PHONE_SIGN_IN = "/sign-in/phone-number";

/**
 * Shown when the number has switched off messages from businesses, so the code
 * can't reach it. The steps are Safaricom's own menu for turning them back on.
 */
export const NUMBER_BLOCKS_BUSINESS_TEXTS_MESSAGE =
  "This number has switched off messages from businesses, so the code can't reach it. On Safaricom, dial *456*9#, choose 5, then 5 again to turn them back on. Then ask for a new code.";

/** How long a code works. The text says so. */
export const CODE_LIFETIME_MINUTES = PHONE_CODE_MINUTES;
export const CODE_LENGTH = PHONE_CODE_LENGTH;
/** Wrong guesses allowed on one code before it stops working. */
export const CODE_ATTEMPTS = 3;

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** A new code to the same person no sooner than this. */
export const RESEND_COOLDOWN_SECONDS = PHONE_RESEND_SECONDS;

export const LIMITS = {
  /** One code a minute for each person. */
  cooldown: { max: 1, windowMs: RESEND_COOLDOWN_SECONDS * 1000 },
  /** Codes a person can ask for in a day, whichever number they try. */
  perPerson: { max: 8, windowMs: DAY },
  /** Codes to one number in an hour, whoever asks. */
  perNumber: { max: 5, windowMs: HOUR },
  /** Codes across everyone in an hour: a ceiling on what texting can cost. */
  everyone: { max: 200, windowMs: HOUR },
  /** Codes a person can try in an hour. */
  checksPerPerson: { max: 12, windowMs: HOUR },
} as const;

export const ALREADY_CONFIRMED_MESSAGE =
  "That number is already confirmed on your account.";
export const SIGN_IN_FIRST_MESSAGE = "Sign in to confirm your phone number.";

export { NOT_CONFIRMED_SIGN_IN_MESSAGE };

export type AllowSend =
  { allowed: true } | { allowed: false; retryAfterMs: number };

export interface PhoneVerificationDeps {
  /** Counts one use of `key` against `limit` and says whether it may go ahead. */
  consume(
    key: string,
    limit: { max: number; windowMs: number },
  ): Promise<AllowSend>;
  /** Sends one text. Never throws. */
  sendSms(input: { to: string; message: string }): Promise<SmsOutcome>;
}

function tooMany(message: string) {
  return new APIError("TOO_MANY_REQUESTS", {
    message,
    code: "TOO_MANY_REQUESTS",
  });
}

function wait(retryAfterMs: number): string {
  const minutes = Math.max(1, Math.ceil(retryAfterMs / MINUTE));
  return minutes <= 1
    ? "a minute"
    : minutes < 120
      ? `${minutes} minutes`
      : `${Math.ceil(minutes / 60)} hours`;
}

export function createPhoneVerification(deps: PhoneVerificationDeps) {
  /** Counts a use of each limit in turn; the first one that is full stops it. */
  async function within(
    uses: Array<
      [
        key: string,
        limit: { max: number; windowMs: number },
        message: (wait: string) => string,
      ]
    >,
  ) {
    for (const [key, limit, message] of uses) {
      const result = await deps.consume(key, limit);
      if (!result.allowed) throw tooMany(message(wait(result.retryAfterMs)));
    }
  }

  /** Runs before every request. */
  const beforeRequest = createAuthMiddleware(async (ctx) => {
    const path = ctx.path ?? "";
    const body = (ctx.body ?? {}) as Record<string, unknown>;

    // Sign-up is email and password. A number sent with it is not kept: a number
    // is saved only once its code has been checked, after sign-up.
    if (path === EMAIL_SIGN_UP) {
      // Removed in place. better-auth merges what a hook returns into the
      // request it already has, which can change a value but can't take a key
      // away, so returning a body without the number would leave it there and
      // the plugin would refuse the whole sign-up.
      delete body.phoneNumber;
      return;
    }

    // Signing in by phone looks for the stored number exactly, so it has to be
    // typed in the stored form.
    if (path === PHONE_SIGN_IN) {
      const typed =
        typeof body.phoneNumber === "string"
          ? normalizeKenyanMobile(body.phoneNumber)
          : null;
      if (!typed) throw invalidNumber();
      return { context: { body: { ...body, phoneNumber: typed } } };
    }

    if (!path.startsWith(PHONE_ROUTES)) return;

    // Everything else the phone plugin offers stays shut.
    if (path !== SEND_CODE && path !== CHECK_CODE) {
      throw new APIError("NOT_FOUND", { message: "Not found" });
    }

    const session = await getSessionFromCtx(ctx);
    if (!session) {
      throw new APIError("UNAUTHORIZED", {
        message: SIGN_IN_FIRST_MESSAGE,
        code: "UNAUTHORIZED",
      });
    }
    const userId = session.user.id;

    const phone =
      typeof body.phoneNumber === "string"
        ? normalizeKenyanMobile(body.phoneNumber)
        : null;
    if (!phone) throw invalidNumber();

    if (path === CHECK_CODE) {
      await within([
        [
          `phone-check:${userId}`,
          LIMITS.checksPerPerson,
          (w) => `Too many tries. Please try again in ${w}.`,
        ],
      ]);
      // The code goes on the signed-in account and nowhere else: no
      // `updatePhoneNumber: false`, which would sign in whoever holds the number.
      return {
        context: {
          body: {
            phoneNumber: phone,
            code: body.code,
            updatePhoneNumber: true,
          },
        },
      };
    }

    // Asking for a code. Check what is cheap and what costs nothing to say
    // first, so a refused request doesn't use up the limits.
    const holder = await ctx.context.adapter.findOne<{
      id: string;
      phoneNumberVerified?: boolean | null;
    }>({
      model: "user",
      where: [{ field: "phoneNumber", value: phone }],
    });
    if (holder && holder.id !== userId) {
      throw new APIError("BAD_REQUEST", {
        message: PHONE_TAKEN_MESSAGE,
        code: "PHONE_NUMBER_TAKEN",
      });
    }
    if (holder && holder.phoneNumberVerified === true) {
      throw new APIError("BAD_REQUEST", {
        message: ALREADY_CONFIRMED_MESSAGE,
        code: "PHONE_ALREADY_CONFIRMED",
      });
    }

    await within([
      [
        `phone-code-wait:${userId}`,
        LIMITS.cooldown,
        (w) => `Please wait ${w} before asking for another code.`,
      ],
      [
        `phone-code:${userId}`,
        LIMITS.perPerson,
        (w) =>
          `You've asked for a lot of codes today. Please try again in ${w}.`,
      ],
      [
        `phone-code-number:${phone}`,
        LIMITS.perNumber,
        (w) =>
          `Too many codes have been sent to that number. Please try again in ${w}.`,
      ],
      [
        "phone-code:all",
        LIMITS.everyone,
        () =>
          "We can't send codes right now. Please try again in a little while.",
      ],
    ]);

    return { context: { body: { phoneNumber: phone } } };
  });

  /** The phone plugin, set up to send codes by text. */
  const plugin = phoneNumber({
    otpLength: CODE_LENGTH,
    expiresIn: CODE_LIFETIME_MINUTES * 60,
    allowedAttempts: CODE_ATTEMPTS,
    // A number that hasn't been confirmed can't be used to sign in.
    requireVerification: true,
    phoneNumberValidator: (number) => normalizeKenyanMobile(number) === number,
    sendOTP: async ({ phoneNumber: to, code }, ctx) => {
      // Only a request for a code may text anyone. Signing in by phone with a
      // number that isn't confirmed makes the plugin issue a code too; that one
      // is never sent.
      if (ctx?.path !== SEND_CODE) return;

      const outcome = await deps.sendSms({
        to,
        message: confirmationCodeMessage(code, CODE_LIFETIME_MINUTES),
      });
      if (outcome.kind === "failed") {
        // The reason is for the log. It never contains the number or the code.
        console.error(`Confirmation code not sent: ${outcome.error}`);
        throw new APIError("INTERNAL_SERVER_ERROR", {
          message:
            outcome.reason === "opted_out"
              ? NUMBER_BLOCKS_BUSINESS_TEXTS_MESSAGE
              : outcome.retryable
                ? "We couldn't send the code just now. Please try again in a few minutes."
                : "We couldn't send the code. Please check the number, or try again later.",
          code: "SMS_NOT_SENT",
        });
      }
    },
  });

  return { beforeRequest, plugin };
}
