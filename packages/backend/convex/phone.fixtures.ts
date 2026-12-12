// A real better-auth, built from the same sign-in rules as the real setup but
// kept in memory, with a text sender that writes to a list instead of texting
// anyone and a rate limiter that keeps its own clock. For the tests that show
// what happens to a request rather than what we hope the settings do.

import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { createSignInRules } from "./lib/signInRules";
import type { AllowSend } from "./lib/phoneVerification";
import type { SmsOutcome } from "./lib/sms";

export const BASE = "http://localhost:3000";
export const PASSWORD = "Sup3r-secret-pw";

export type Row = Record<string, unknown>;

export interface SentText {
  to: string;
  message: string;
  /** The six-digit code in the message. */
  code: string;
}

export function makeAuth(options: { outcome?: () => SmsOutcome } = {}) {
  const db: Record<string, Row[]> = {
    user: [],
    session: [],
    account: [],
    verification: [],
  };

  // The texts that would have gone out.
  const texts: SentText[] = [];
  // The rate limiter, on a clock the test moves.
  const clock = { now: 1_000_000 };
  const counters = new Map<string, { count: number; windowStart: number }>();

  const consume = async (
    key: string,
    limit: { max: number; windowMs: number },
  ): Promise<AllowSend> => {
    const existing = counters.get(key);
    if (!existing || clock.now - existing.windowStart > limit.windowMs) {
      counters.set(key, { count: 1, windowStart: clock.now });
      return { allowed: true };
    }
    if (existing.count >= limit.max) {
      return {
        allowed: false,
        retryAfterMs: limit.windowMs - (clock.now - existing.windowStart),
      };
    }
    existing.count += 1;
    return { allowed: true };
  };

  const rules = createSignInRules({
    consume,
    sendSms: async ({ to, message }) => {
      const outcome = options.outcome?.() ?? { kind: "sent" as const };
      if (outcome.kind === "sent") {
        texts.push({ to, message, code: /\b(\d{6})\b/.exec(message)![1] });
      }
      return outcome;
    },
  });

  const auth = betterAuth({
    baseURL: BASE,
    secret: "a-test-secret-that-is-long-enough-for-better-auth",
    database: memoryAdapter(db),
    trustedOrigins: [BASE],
    emailAndPassword: { enabled: true, requireEmailVerification: false },
    advanced: {
      useSecureCookies: true,
      defaultCookieAttributes: { sameSite: "none", secure: true },
    },
    plugins: [rules.phonePlugin],
    // The same Google and phone number settings as the real sign-in setup.
    ...rules.options,
  });
  return { auth, db, texts, clock, counters };
}
export type World = ReturnType<typeof makeAuth>;
type Auth = World["auth"];

// ---- Requests ---------------------------------------------------------------

function cookieHeader(headers: Headers): string {
  return headers
    .getSetCookie()
    .filter((line) => !/max-age=0/i.test(line))
    .map((line) => line.split(";")[0])
    .join("; ");
}

function post(path: string, body: unknown, cookie = "") {
  return new Request(`${BASE}/api/auth${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: BASE,
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

export async function send(
  auth: Auth,
  path: string,
  body: unknown,
  cookie = "",
) {
  const res = await auth.handler(post(path, body, cookie));
  const json = (await res.json().catch(() => null)) as {
    message?: string;
    code?: string;
    status?: boolean;
    user?: {
      id?: string;
      phoneNumber?: string | null;
      phoneNumberVerified?: boolean;
    };
  } | null;
  return { status: res.status, json, cookie: cookieHeader(res.headers) };
}

let counter = 0;

/** Signs up with an email and a password, as the sign-up form does. */
export const signUp = (auth: Auth, body: Record<string, unknown> = {}) =>
  send(auth, "/sign-up/email", {
    name: "Wanjiru Kamau",
    email: `wanjiru${++counter}@example.test`,
    password: PASSWORD,
    ...body,
  });

export const signInByPhone = (auth: Auth, phone: string, password = PASSWORD) =>
  send(auth, "/sign-in/phone-number", { phoneNumber: phone, password });

export const askForCode = (auth: Auth, phone: string, cookie = "") =>
  send(auth, "/phone-number/send-otp", { phoneNumber: phone }, cookie);

export const checkCode = (
  auth: Auth,
  phone: string,
  code: string,
  cookie = "",
  extra: Record<string, unknown> = {},
) =>
  send(
    auth,
    "/phone-number/verify",
    { phoneNumber: phone, code, ...extra },
    cookie,
  );

/** The numbers saved on accounts. */
export const storedNumbers = (db: World["db"]) =>
  db.user.map((user) => user.phoneNumber ?? null);

/** Signs up and returns the cookie of the signed-in account. */
export async function signedUp(
  world: World,
  body: Record<string, unknown> = {},
) {
  const res = await signUp(world.auth, body);
  if (res.status !== 200) throw new Error(`sign-up failed: ${res.status}`);
  return { cookie: res.cookie, id: res.json!.user!.id as string };
}

/**
 * Signs up, asks for a code to `phone` and sends back the right one, so the
 * number ends up confirmed on the account. Returns the signed-in cookie.
 */
export async function signedUpAndConfirmed(
  world: World,
  phone = "0712 345 678",
  body: Record<string, unknown> = {},
) {
  const { cookie, id } = await signedUp(world, body);
  const asked = await askForCode(world.auth, phone, cookie);
  if (asked.status !== 200) throw new Error(`no code: ${asked.status}`);
  const code = world.texts[world.texts.length - 1].code;
  const checked = await checkCode(world.auth, phone, code, cookie);
  if (checked.status !== 200)
    throw new Error(`not confirmed: ${checked.status}`);
  // A minute on, so the next code can be asked for.
  world.clock.now += 61_000;
  return { cookie, id };
}
