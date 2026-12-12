import { APIError } from "better-auth/api";
import {
  KENYAN_MOBILE_MESSAGE,
  normalizeKenyanMobile,
} from "@gouplift/shared/phone";

// Phone numbers on accounts must be Kenyan mobile numbers, kept as
// +254XXXXXXXXX. The forms say so, but a form can't stop a request that doesn't
// come from it, so the same rule is enforced here, inside better-auth, for
// every way a number can reach an account:
//
// - the request rules in phoneVerification.ts tidy and check the number on
//   every request that carries one (asking for a code, checking it, signing
//   in by phone);
// - database hooks, below, check it again whenever an account's number is
//   stored or changed, so no other route can put in another country's number or
//   an unusual spelling of a Kenyan one.
//
// A number is only ever saved once its owner has confirmed it with a code (see
// phoneVerification.ts). Accounts made with Google start with no number.

export const PHONE_TAKEN_MESSAGE =
  "That phone number is already used by another account. Sign in with it, or use a different number.";

export const invalidNumber = () =>
  new APIError("BAD_REQUEST", {
    message: KENYAN_MOBILE_MESSAGE,
    code: "INVALID_PHONE_NUMBER",
  });

/** The part of better-auth's request context the database hooks use. */
export interface PhoneHookContext {
  context: {
    adapter: {
      findOne<T>(query: {
        model: string;
        where: Array<{ field: string; value: string }>;
      }): Promise<T | null>;
    };
  };
}

/**
 * Refuses a number another account already holds, in words a person can act
 * on, when someone is signing up. (The database refuses it too, with a message
 * nobody would understand.) Outside a request there is nobody to tell, so the
 * database check stands alone.
 */
async function refuseIfTaken(
  ctx: PhoneHookContext | null,
  phoneNumber: string,
): Promise<void> {
  if (!ctx) return;
  const holder = await ctx.context.adapter.findOne<{ id: string }>({
    model: "user",
    where: [{ field: "phoneNumber", value: phoneNumber }],
  });
  if (holder) {
    throw new APIError("BAD_REQUEST", {
      message: PHONE_TAKEN_MESSAGE,
      code: "PHONE_NUMBER_TAKEN",
    });
  }
}

/** Runs just before an account is stored. */
export async function beforeUserCreated(
  user: { phoneNumber?: unknown } & Record<string, unknown>,
  ctx: PhoneHookContext | null,
): Promise<{ data: Record<string, unknown> } | void> {
  // Signed in with Google: no number to check.
  if (user.phoneNumber === undefined || user.phoneNumber === null) return;

  const phoneNumber =
    typeof user.phoneNumber === "string"
      ? normalizeKenyanMobile(user.phoneNumber)
      : null;
  if (!phoneNumber) throw invalidNumber();

  await refuseIfTaken(ctx, phoneNumber);
  return { data: { ...user, phoneNumber } };
}

/**
 * Runs just before an account's details are changed. Only a change to the
 * number matters here; the database refuses a number someone else holds.
 */
export async function beforeUserUpdated(
  changes: { phoneNumber?: unknown } & Record<string, unknown>,
): Promise<{ data: Record<string, unknown> } | void> {
  // Not touching the number: nothing to check.
  if (changes.phoneNumber === undefined) return;

  const phoneNumber =
    typeof changes.phoneNumber === "string"
      ? normalizeKenyanMobile(changes.phoneNumber)
      : null;
  if (!phoneNumber) throw invalidNumber();

  return { data: { ...changes, phoneNumber } };
}

/** The database rules as better-auth settings. */
export const kenyanPhoneRules = {
  databaseHooks: {
    user: {
      create: { before: beforeUserCreated },
      update: { before: beforeUserUpdated },
    },
  },
};
