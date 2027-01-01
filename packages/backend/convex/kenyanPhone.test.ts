// @vitest-environment node
//
// Phone numbers on accounts must be Kenyan mobile numbers that their owner has
// confirmed with a code sent by text, kept as +254XXXXXXXXX. These run
// better-auth's real sign-up, sign-in, code and profile-update code against an
// in-memory database, with the same rules the real sign-in setup uses, so they
// show what happens to a request rather than what we hope the settings do.

import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PHONE_TAKEN_MESSAGE,
  beforeUserCreated,
  beforeUserUpdated,
} from "./lib/kenyanPhone";
import {
  ALREADY_CONFIRMED_MESSAGE,
  CODE_ATTEMPTS,
  LIMITS,
  NOT_CONFIRMED_SIGN_IN_MESSAGE,
  NUMBER_BLOCKS_BUSINESS_TEXTS_MESSAGE,
  SIGN_IN_FIRST_MESSAGE,
} from "./lib/phoneVerification";
import { createSignInRules } from "./lib/signInRules";
import {
  KENYAN_MOBILE_MESSAGE,
  SIGN_IN_IDENTIFIER_MESSAGE,
  parseSignInIdentifier,
} from "@gouplift/shared/phone";
import { signInSchema, signUpSchema } from "@gouplift/shared/validations/auth";
import {
  PASSWORD,
  askForCode,
  checkCode,
  makeAuth,
  send,
  signInByPhone,
  signUp,
  signedUp,
  signedUpAndConfirmed,
  storedNumbers,
} from "./phone.fixtures";

afterEach(() => {
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------

describe("what counts as a Kenyan mobile number when signing in", () => {
  it("turns any usual way of typing a Kenyan mobile into +254XXXXXXXXX", () => {
    for (const typed of [
      "0712345678",
      "0712 345 678",
      "+254712345678",
      "+254 712 345 678",
      "254712345678",
      "0712-345-678",
      " (0712) 345678 ",
    ]) {
      expect(parseSignInIdentifier(typed), typed).toEqual({
        kind: "phone",
        phoneNumber: "+254712345678",
      });
    }
    expect(parseSignInIdentifier("0112345678")).toEqual({
      kind: "phone",
      phoneNumber: "+254112345678",
    });
  });

  it("takes an email address as it is", () => {
    expect(parseSignInIdentifier("  wanjiru@example.test ")).toEqual({
      kind: "email",
      email: "wanjiru@example.test",
    });
  });

  it("turns away numbers that aren't Kenyan mobiles", () => {
    for (const typed of [
      "+14155550123", // American
      "+255712345678", // Tanzanian
      "+256712345678", // Ugandan
      "0212345678", // a Nairobi landline
      "0812345678",
      "+25471234567", // one digit short
      "+2547123456789", // one digit long
      "712345678", // no prefix
      "abc",
      "",
      "   ",
    ]) {
      expect(parseSignInIdentifier(typed), typed).toBeNull();
    }
  });
});

describe("the sign-up and sign-in forms", () => {
  const signUpInput = {
    firstName: "Wanjiru",
    middleName: "",
    lastName: "Kamau",
    email: "wanjiru@example.test",
    password: "Sup3rsecret",
    confirmPassword: "Sup3rsecret",
    acceptedLegal: true,
  };

  it("sign-up asks for no phone number: it is confirmed later, with a code", () => {
    const parsed = signUpSchema.safeParse(signUpInput);
    expect(parsed.success).toBe(true);
    expect(parsed.success && "phoneNumber" in parsed.data).toBe(false);
  });

  it("the messages tell a person what to type", () => {
    // These are the words people see, so they are pinned here rather than
    // compared with themselves.
    expect(KENYAN_MOBILE_MESSAGE).toBe(
      "Enter a Kenyan mobile number, like 0712 345 678.",
    );
    expect(SIGN_IN_IDENTIFIER_MESSAGE).toBe(
      "Enter your email address or a Kenyan mobile number, like 0712 345 678.",
    );
  });

  it("sign-in accepts an email or a Kenyan mobile number", () => {
    for (const identifier of [
      "wanjiru@example.test",
      "0712345678",
      "+254712345678",
    ]) {
      expect(
        signInSchema.safeParse({ identifier, password: "x" }).success,
        identifier,
      ).toBe(true);
    }
  });

  it("sign-in turns away another country's number before anything is sent", () => {
    const parsed = signInSchema.safeParse({
      identifier: "+14155550123",
      password: "x",
    });
    expect(parsed.success).toBe(false);
    expect(!parsed.success && parsed.error.issues[0].message).toBe(
      SIGN_IN_IDENTIFIER_MESSAGE,
    );
    // Left empty it says what is missing rather than what is wrong.
    const empty = signInSchema.safeParse({ identifier: "", password: "x" });
    expect(!empty.success && empty.error.issues[0].message).toBe(
      "Email or phone number is required",
    );
  });
});

describe("signing up", () => {
  it("needs only an email and a password, and makes an account with no number", async () => {
    const world = makeAuth();
    const res = await signUp(world.auth);
    expect(res.status).toBe(200);
    expect(world.db.user).toHaveLength(1);
    expect(storedNumbers(world.db)).toEqual([null]);
    expect(world.texts).toEqual([]);
  });

  it("doesn't keep a number sent with the sign-up, however valid", async () => {
    // A number is saved only once its code has been checked. better-auth refuses
    // to save one that hasn't been, so the number is dropped before it gets there.
    const world = makeAuth();
    for (const phoneNumber of [
      "0712 345 678",
      "+254712345678",
      "+14155550123",
    ]) {
      const res = await signUp(world.auth, { phoneNumber });
      expect(res.status, phoneNumber).toBe(200);
    }
    expect(world.db.user).toHaveLength(3);
    expect(storedNumbers(world.db)).toEqual([null, null, null]);
    expect(world.texts).toEqual([]);
  });

  it("lets two people sign up with the same number typed in, since neither has it yet", async () => {
    const world = makeAuth();
    expect(
      (await signUp(world.auth, { phoneNumber: "0712345678" })).status,
    ).toBe(200);
    expect(
      (await signUp(world.auth, { phoneNumber: "0712345678" })).status,
    ).toBe(200);
  });
});

describe("confirming a number", () => {
  it("texts a code to the number in the stored form, however it was typed", async () => {
    const cases: Array<[typed: string, stored: string]> = [
      ["0712345678", "+254712345678"],
      ["0722 000 111", "+254722000111"],
      ["+254 733 000 111", "+254733000111"],
      ["254744000111", "+254744000111"],
      ["0112-345-678", "+254112345678"],
    ];
    const world = makeAuth();
    for (const [typed, stored] of cases) {
      const { cookie } = await signedUp(world);
      const res = await askForCode(world.auth, typed, cookie);
      expect(res.status, typed).toBe(200);
      expect(world.texts[world.texts.length - 1].to, typed).toBe(stored);
    }
    expect(world.texts).toHaveLength(cases.length);
  });

  it("says what the code is, how long it lasts, and not to share it", async () => {
    const world = makeAuth();
    const { cookie } = await signedUp(world);
    await askForCode(world.auth, "0712345678", cookie);
    const [text] = world.texts;
    expect(text.message).toContain(text.code);
    expect(text.code).toMatch(/^\d{6}$/);
    expect(text.message).toContain("5 minutes");
    expect(text.message).toMatch(/never share/i);
  });

  it("saves nothing until the code comes back", async () => {
    const world = makeAuth();
    const { cookie } = await signedUp(world);
    await askForCode(world.auth, "0712345678", cookie);
    expect(storedNumbers(world.db)).toEqual([null]);
  });

  it("saves the number as confirmed when the code is right", async () => {
    const world = makeAuth();
    const { cookie, id } = await signedUp(world);
    await askForCode(world.auth, "0712 345 678", cookie);
    const res = await checkCode(
      world.auth,
      "0712 345 678",
      world.texts[0].code,
      cookie,
    );
    expect(res.status).toBe(200);
    expect(res.json?.user?.id).toBe(id);
    expect(res.json?.user?.phoneNumber).toBe("+254712345678");
    expect(res.json?.user?.phoneNumberVerified).toBe(true);
    expect(storedNumbers(world.db)).toEqual(["+254712345678"]);
    expect(world.db.user[0].phoneNumberVerified).toBe(true);
  });

  it("turns away a wrong code and saves nothing", async () => {
    const world = makeAuth();
    const { cookie } = await signedUp(world);
    await askForCode(world.auth, "0712345678", cookie);
    const wrong = world.texts[0].code === "000000" ? "111111" : "000000";
    const res = await checkCode(world.auth, "0712345678", wrong, cookie);
    expect(res.status).toBe(400);
    expect(storedNumbers(world.db)).toEqual([null]);
  });

  it("stops accepting a code after a few wrong guesses, even the right one", async () => {
    const world = makeAuth();
    const { cookie } = await signedUp(world);
    await askForCode(world.auth, "0712345678", cookie);
    const right = world.texts[0].code;
    const wrong = right === "000000" ? "111111" : "000000";
    for (let i = 0; i < CODE_ATTEMPTS; i++) {
      expect(
        (await checkCode(world.auth, "0712345678", wrong, cookie)).status,
      ).toBe(400);
    }
    const res = await checkCode(world.auth, "0712345678", right, cookie);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(storedNumbers(world.db)).toEqual([null]);
  });

  it("only accepts a code for the number it was sent to", async () => {
    const world = makeAuth();
    const { cookie } = await signedUp(world);
    await askForCode(world.auth, "0712345678", cookie);
    const res = await checkCode(
      world.auth,
      "0722000111",
      world.texts[0].code,
      cookie,
    );
    expect(res.status).toBe(400);
    expect(storedNumbers(world.db)).toEqual([null]);
  });

  it("only accepts a code once", async () => {
    const world = makeAuth();
    const { cookie } = await signedUp(world);
    await askForCode(world.auth, "0712345678", cookie);
    const code = world.texts[0].code;
    expect(
      (await checkCode(world.auth, "0712345678", code, cookie)).status,
    ).toBe(200);
    expect(
      (await checkCode(world.auth, "0712345678", code, cookie)).status,
    ).toBe(400);
  });

  it("stops accepting a code after five minutes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const world = makeAuth();
    const { cookie } = await signedUp(world);
    await askForCode(world.auth, "0712345678", cookie);
    vi.setSystemTime(Date.now() + 5 * 60 * 1000 + 1000);
    const res = await checkCode(
      world.auth,
      "0712345678",
      world.texts[0].code,
      cookie,
    );
    expect(res.status).toBe(400);
    expect(storedNumbers(world.db)).toEqual([null]);
  });

  it("turns away a number that isn't a Kenyan mobile, without sending anything", async () => {
    const world = makeAuth();
    const { cookie } = await signedUp(world);
    for (const phoneNumber of [
      "+14155550123",
      "+255712345678",
      "0212345678",
      "+25471234567",
      "not a number",
      "",
    ]) {
      const asked = await askForCode(world.auth, phoneNumber, cookie);
      expect(asked.status, phoneNumber).toBe(400);
      expect(asked.json?.message, phoneNumber).toBe(KENYAN_MOBILE_MESSAGE);
      const checked = await checkCode(
        world.auth,
        phoneNumber,
        "123456",
        cookie,
      );
      expect(checked.status, phoneNumber).toBe(400);
      expect(checked.json?.message, phoneNumber).toBe(KENYAN_MOBILE_MESSAGE);
    }
    expect(world.texts).toEqual([]);
    // Those refusals didn't use up the person's one-a-minute.
    expect((await askForCode(world.auth, "0712345678", cookie)).status).toBe(
      200,
    );
  });

  it("refuses a number another account has confirmed, whichever way it is typed, without sending anything", async () => {
    const world = makeAuth();
    await signedUpAndConfirmed(world, "0712 345 678");
    const { cookie } = await signedUp(world);
    const sent = world.texts.length;
    for (const typed of ["0712345678", "+254712345678", "254 712 345 678"]) {
      const res = await askForCode(world.auth, typed, cookie);
      expect(res.status, typed).toBe(400);
      expect(res.json?.message, typed).toBe(PHONE_TAKEN_MESSAGE);
    }
    expect(world.texts).toHaveLength(sent);
  });

  it("says so when the number is already confirmed on the same account", async () => {
    const world = makeAuth();
    const { cookie } = await signedUpAndConfirmed(world, "0712345678");
    const res = await askForCode(world.auth, "0712 345 678", cookie);
    expect(res.status).toBe(400);
    expect(res.json?.message).toBe(ALREADY_CONFIRMED_MESSAGE);
  });

  it("lets a confirmed account move to another number by confirming that one", async () => {
    const world = makeAuth();
    const { cookie } = await signedUpAndConfirmed(world, "0712345678");
    await askForCode(world.auth, "0722 000 111", cookie);
    const res = await checkCode(
      world.auth,
      "0722 000 111",
      world.texts[world.texts.length - 1].code,
      cookie,
    );
    expect(res.status).toBe(200);
    expect(storedNumbers(world.db)).toEqual(["+254722000111"]);
  });

  it("needs someone to be signed in, to ask for a code or to check one", async () => {
    const world = makeAuth();
    const asked = await askForCode(world.auth, "0712345678");
    expect(asked.status).toBe(401);
    expect(asked.json?.message).toBe(SIGN_IN_FIRST_MESSAGE);
    const checked = await checkCode(world.auth, "0712345678", "123456");
    expect(checked.status).toBe(401);
    expect(world.texts).toEqual([]);
    expect(checked.cookie).toBe("");
  });

  it("tells the person when the text couldn't be sent, and saves nothing", async () => {
    const world = makeAuth({
      outcome: () => ({ kind: "failed", retryable: true, error: "down" }),
    });
    const { cookie } = await signedUp(world);
    const res = await askForCode(world.auth, "0712345678", cookie);
    expect(res.status).toBe(500);
    expect(res.json?.code).toBe("SMS_NOT_SENT");
    expect(res.json?.message).toMatch(/try again/i);
    expect(storedNumbers(world.db)).toEqual([null]);
  });

  it("tells the person when their number has switched off messages from businesses", async () => {
    const world = makeAuth({
      outcome: () => ({
        kind: "failed",
        retryable: false,
        reason: "opted_out",
        error: "UserInBlacklist (406)",
      }),
    });
    const { cookie } = await signedUp(world);
    const res = await askForCode(world.auth, "0712345678", cookie);
    expect(res.status).toBe(500);
    expect(res.json?.code).toBe("SMS_NOT_SENT");
    expect(res.json?.message).toBe(NUMBER_BLOCKS_BUSINESS_TEXTS_MESSAGE);
    expect(res.json?.message).toContain("*456*9#");
    expect(storedNumbers(world.db)).toEqual([null]);
  });

  it("keeps problems on our side out of what the person reads", async () => {
    for (const reason of ["sender_not_accepted", "out_of_credit"] as const) {
      const world = makeAuth({
        outcome: () => ({
          kind: "failed",
          retryable: false,
          reason,
          error: "x",
        }),
      });
      const { cookie } = await signedUp(world);
      const res = await askForCode(world.auth, "0712345678", cookie);
      expect(res.json?.message).toMatch(/couldn't send the code/i);
      expect(res.json?.message).not.toMatch(/sender|balance|credit|\*456/i);
    }
  });
});

describe("the limits on codes", () => {
  const nextNumber = (i: number) => `0711${String(i).padStart(6, "0")}`;

  it("lets a person ask for one code a minute", async () => {
    const world = makeAuth();
    const { cookie } = await signedUp(world);
    expect((await askForCode(world.auth, "0712345678", cookie)).status).toBe(
      200,
    );
    const again = await askForCode(world.auth, "0712345678", cookie);
    expect(again.status).toBe(429);
    expect(again.json?.message).toMatch(/wait a minute/i);
    expect(world.texts).toHaveLength(1);

    world.clock.now += LIMITS.cooldown.windowMs + 1000;
    expect((await askForCode(world.auth, "0712345678", cookie)).status).toBe(
      200,
    );
    expect(world.texts).toHaveLength(2);
  });

  it("limits how many codes one number gets in an hour, whoever asks", async () => {
    const world = makeAuth();
    for (let i = 0; i < LIMITS.perNumber.max; i++) {
      const { cookie } = await signedUp(world);
      expect((await askForCode(world.auth, "0712345678", cookie)).status).toBe(
        200,
      );
    }
    const { cookie } = await signedUp(world);
    const res = await askForCode(world.auth, "0712345678", cookie);
    expect(res.status).toBe(429);
    expect(res.json?.message).toMatch(/too many codes/i);
    expect(world.texts).toHaveLength(LIMITS.perNumber.max);

    world.clock.now += LIMITS.perNumber.windowMs + 1000;
    expect((await askForCode(world.auth, "0712345678", cookie)).status).toBe(
      200,
    );
  });

  it("limits how many codes one person can ask for in a day, whichever numbers they try", async () => {
    const world = makeAuth();
    const { cookie } = await signedUp(world);
    for (let i = 0; i < LIMITS.perPerson.max; i++) {
      expect(
        (await askForCode(world.auth, nextNumber(i), cookie)).status,
        String(i),
      ).toBe(200);
      world.clock.now += LIMITS.cooldown.windowMs + 1000;
    }
    const res = await askForCode(world.auth, nextNumber(99), cookie);
    expect(res.status).toBe(429);
    expect(res.json?.message).toMatch(/a lot of codes/i);
  });

  it("has a ceiling across everyone, so texting can't cost more than that an hour", async () => {
    const world = makeAuth();
    world.counters.set("phone-code:all", {
      count: LIMITS.everyone.max,
      windowStart: world.clock.now,
    });
    const { cookie } = await signedUp(world);
    const res = await askForCode(world.auth, "0712345678", cookie);
    expect(res.status).toBe(429);
    expect(res.json?.message).toMatch(/can't send codes right now/i);
    expect(world.texts).toEqual([]);
  });

  it("limits how many codes a person can try in an hour", async () => {
    const world = makeAuth();
    const { cookie } = await signedUp(world);
    await askForCode(world.auth, "0712345678", cookie);
    const wrong = world.texts[0].code === "000000" ? "111111" : "000000";
    for (let i = 0; i < LIMITS.checksPerPerson.max; i++) {
      const res = await checkCode(world.auth, "0712345678", wrong, cookie);
      expect(res.status, String(i)).not.toBe(429);
    }
    const res = await checkCode(
      world.auth,
      "0712345678",
      world.texts[0].code,
      cookie,
    );
    expect(res.status).toBe(429);
    expect(storedNumbers(world.db)).toEqual([null]);
  });
});

describe("what the phone plugin leaves shut", () => {
  it("closes resetting a password by phone, signed in or not", async () => {
    const world = makeAuth();
    const { cookie } = await signedUpAndConfirmed(world, "0712345678");
    for (const path of [
      "/phone-number/request-password-reset",
      "/phone-number/reset-password",
    ]) {
      for (const who of ["", cookie]) {
        const res = await send(
          world.auth,
          path,
          {
            phoneNumber: "0712345678",
            otp: "123456",
            newPassword: "Br4nd-new-pw",
          },
          who,
        );
        expect(res.status, path).toBe(404);
      }
    }
    expect(world.texts).toHaveLength(1);
  });

  it("never signs anyone in with a code alone", async () => {
    const world = makeAuth();
    // One account holds a confirmed number; someone else, not signed in, can't
    // get into it with a code, and a signed-in person can't ask for it to be
    // used that way.
    await signedUpAndConfirmed(world, "0712345678");
    const stranger = await signedUp(world);
    const sessionsBefore = world.db.session.length;

    const anonymous = await checkCode(world.auth, "0712345678", "123456");
    expect(anonymous.status).toBe(401);
    expect(anonymous.cookie).toBe("");

    await askForCode(world.auth, "0722000111", stranger.cookie);
    const res = await checkCode(
      world.auth,
      "0722000111",
      world.texts[world.texts.length - 1].code,
      stranger.cookie,
      { updatePhoneNumber: false, disableSession: false },
    );
    // The code went on the stranger's own account, and nobody was signed in.
    expect(res.status).toBe(200);
    expect(res.json?.user?.id).toBe(stranger.id);
    expect(world.db.session).toHaveLength(sessionsBefore);
    expect(storedNumbers(world.db)).toEqual(["+254712345678", "+254722000111"]);
  });

  it("never texts anyone because someone tried to sign in by phone", async () => {
    const world = makeAuth();
    await signUp(world.auth, { email: "legacy@example.test" });
    // How an account made before numbers were confirmed looks.
    world.db.user[0].phoneNumber = "+254712345678";
    world.db.user[0].phoneNumberVerified = false;

    const res = await signInByPhone(world.auth, "0712345678");
    expect(res.status).toBe(401);
    expect(res.cookie).toBe("");
    expect(world.texts).toEqual([]);
  });

  it("doesn't let the number be changed through the profile route", async () => {
    const world = makeAuth();
    const { cookie } = await signedUpAndConfirmed(world, "0712345678");
    for (const phoneNumber of ["0722 000 111", "+14155550123", ""]) {
      const res = await send(
        world.auth,
        "/update-user",
        { phoneNumber },
        cookie,
      );
      expect(res.status, phoneNumber).toBe(400);
    }
    expect(storedNumbers(world.db)).toEqual(["+254712345678"]);
  });
});

describe("signing in by phone", () => {
  it("finds the account however the number is typed, once it is confirmed", async () => {
    const world = makeAuth();
    await signedUpAndConfirmed(world, "0712 345 678");

    for (const typed of [
      "0712345678",
      "0712 345 678",
      "+254712345678",
      "+254 712 345 678",
      "254712345678",
    ]) {
      const res = await signInByPhone(world.auth, typed);
      expect(res.status, typed).toBe(200);
      expect(res.cookie, typed).toContain("session_token");
    }
  });

  it("still needs the right password", async () => {
    const world = makeAuth();
    await signedUpAndConfirmed(world);
    const res = await signInByPhone(
      world.auth,
      "0712345678",
      "wrong-Password-1",
    );
    expect(res.status).toBe(401);
    expect(res.cookie).toBe("");
  });

  it("finds nothing for a number nobody has confirmed, even if someone typed it at sign-up", async () => {
    const world = makeAuth();
    await signUp(world.auth, { phoneNumber: "0712 345 678" });
    const res = await signInByPhone(world.auth, "0712345678");
    expect(res.status).toBe(401);
    expect(res.cookie).toBe("");
  });

  it("says nothing about whether a Kenyan number has an account", async () => {
    const world = makeAuth();
    await signedUpAndConfirmed(world);
    const wrongPassword = await signInByPhone(
      world.auth,
      "0712345678",
      "nope-nope-1",
    );
    const noSuchNumber = await signInByPhone(
      world.auth,
      "0799999999",
      "nope-nope-1",
    );
    expect(noSuchNumber.status).toBe(wrongPassword.status);
    expect(noSuchNumber.json?.message).toBe(wrongPassword.json?.message);
  });

  it("turns away a number from another country, whoever holds it", async () => {
    const world = makeAuth();
    await signedUpAndConfirmed(world);
    for (const typed of ["+14155550123", "+255712345678", "0212345678", ""]) {
      const res = await signInByPhone(world.auth, typed);
      expect(res.status, typed).toBe(400);
      expect(res.json?.message, typed).toBe(KENYAN_MOBILE_MESSAGE);
      expect(res.cookie, typed).toBe("");
    }
  });

  it("turns away an older account whose number was never confirmed, and says to use email", async () => {
    const world = makeAuth();
    await signUp(world.auth, { email: "legacy@example.test" });
    world.db.user[0].phoneNumber = "+254712345678";
    world.db.user[0].phoneNumberVerified = false;
    const res = await signInByPhone(world.auth, "0712345678");
    expect(res.status).toBe(401);
    expect(res.json?.code).toBe("PHONE_NUMBER_NOT_VERIFIED");
    // The sign-in page words it (NOT_CONFIRMED_SIGN_IN_MESSAGE).
    expect(NOT_CONFIRMED_SIGN_IN_MESSAGE).toMatch(/sign in with your email/i);
  });

  it("leaves signing in with an email address as it was", async () => {
    const world = makeAuth();
    await signUp(world.auth, { email: "wanjiru@example.test" });
    const res = await send(world.auth, "/sign-in/email", {
      email: "wanjiru@example.test",
      password: PASSWORD,
    });
    expect(res.status).toBe(200);
    expect(res.cookie).toContain("session_token");
  });
});

describe("changing the number on an account", () => {
  async function confirmed() {
    const world = makeAuth();
    const { cookie, id } = await signedUpAndConfirmed(world, "0712345678");
    const { internalAdapter } = await world.auth.$context;
    return { ...world, cookie, internalAdapter, id };
  }

  it("keeps a new Kenyan number in the stored form, whatever changes it", async () => {
    const { db, internalAdapter, id } = await confirmed();
    await internalAdapter.updateUser(id, { phoneNumber: "0722 000 111" });
    expect(storedNumbers(db)).toEqual(["+254722000111"]);
  });

  it("refuses a number from another country, whatever changes it", async () => {
    const { db, internalAdapter, id } = await confirmed();
    await expect(
      internalAdapter.updateUser(id, { phoneNumber: "+14155550123" }),
    ).rejects.toThrow();
    expect(storedNumbers(db)).toEqual(["+254712345678"]);
  });

  it("refuses to clear the number, whatever changes it", async () => {
    const { db, internalAdapter, id } = await confirmed();
    for (const phoneNumber of ["", null]) {
      await expect(
        internalAdapter.updateUser(id, { phoneNumber }),
      ).rejects.toThrow();
    }
    expect(storedNumbers(db)).toEqual(["+254712345678"]);
  });

  it("doesn't get in the way of changing anything else", async () => {
    const { auth, db, cookie } = await confirmed();
    const res = await send(
      auth,
      "/update-user",
      { name: "Wanjiru N. Kamau" },
      cookie,
    );
    expect(res.status).toBe(200);
    expect(db.user[0].name).toBe("Wanjiru N. Kamau");
    expect(storedNumbers(db)).toEqual(["+254712345678"]);
  });
});

describe("accounts that have no number, or an older one", () => {
  it("lets someone in with Google, who has no phone number at all", async () => {
    const { auth, db } = makeAuth();
    const { internalAdapter } = await auth.$context;
    const user = await internalAdapter.createUser(
      {
        email: "google-person@example.test",
        name: "Google Person",
        emailVerified: true,
      },
      { method: "oauth", oauth: { providerId: "google" } },
    );
    expect(user.id).toBeTruthy();
    expect(db.user).toHaveLength(1);
    expect(db.user[0].phoneNumber ?? null).toBeNull();
  });

  it("doesn't lock out an account saved with a number from another country", async () => {
    const { auth, db } = makeAuth();
    const made = await signUp(auth, { email: "old@example.test" });
    expect(made.status).toBe(200);
    // How it would have been stored before this rule.
    db.user[0].phoneNumber = "+14155550123";

    // Email still works, and so does changing anything but the number.
    const login = await send(auth, "/sign-in/email", {
      email: "old@example.test",
      password: PASSWORD,
    });
    expect(login.status).toBe(200);
    const renamed = await send(
      auth,
      "/update-user",
      { name: "Old Account" },
      login.cookie,
    );
    expect(renamed.status).toBe(200);
    expect(db.user[0].phoneNumber).toBe("+14155550123");

    // Signing in by that number is what is closed.
    expect((await signInByPhone(auth, "+14155550123")).status).toBe(400);
  });
});

describe("the settings that carry the rules", () => {
  const rules = createSignInRules({
    consume: async () => ({ allowed: true }),
    sendSms: async () => ({ kind: "sent" }),
  });

  it("keep Google's linking hooks alongside the phone rules", () => {
    // Both use better-auth's hook slots: neither may replace the other.
    expect(rules.options.hooks.before).toBeDefined();
    expect(rules.options.hooks.after).toBeDefined();
    expect(rules.options.databaseHooks.user.create.before).toBeDefined();
    expect(rules.options.databaseHooks.user.update.before).toBeDefined();
    expect(rules.options.databaseHooks.account.create.before).toBeDefined();
    expect(rules.options.account.accountLinking.enabled).toBe(true);
  });

  it("bring the phone plugin that sends the codes", () => {
    expect(rules.phonePlugin.id).toBe("phone-number");
  });
});

describe("the rule when an account is stored", () => {
  const refusal = {
    statusCode: 400,
    body: { code: "INVALID_PHONE_NUMBER", message: KENYAN_MOBILE_MESSAGE },
  };
  const asking = (holder: unknown) => {
    const looked: unknown[] = [];
    return {
      looked,
      ctx: {
        context: {
          adapter: {
            findOne: async (query: unknown) => {
              looked.push(query);
              return holder as never;
            },
          },
        },
      },
    };
  };

  it("lets through an account with no number at all, which is what Google sign-in makes", async () => {
    const { ctx, looked } = asking({ id: "someone" });
    for (const phoneNumber of [undefined, null]) {
      expect(
        await beforeUserCreated({ name: "G", phoneNumber }, ctx),
        String(phoneNumber),
      ).toBeUndefined();
    }
    expect(await beforeUserCreated({ name: "G" }, ctx)).toBeUndefined();
    expect(looked).toEqual([]);
  });

  it("turns away a number that isn't a Kenyan mobile, or isn't text", async () => {
    const { ctx } = asking(null);
    for (const phoneNumber of [
      "+14155550123",
      "",
      "0212345678",
      712345678,
      false,
    ]) {
      await expect(
        beforeUserCreated({ name: "G", phoneNumber }, ctx),
        String(phoneNumber),
      ).rejects.toMatchObject(refusal);
    }
  });

  it("stores a Kenyan number in the stored form, with the rest of the account as it was", async () => {
    const { ctx } = asking(null);
    expect(
      await beforeUserCreated(
        { name: "W", email: "w@example.test", phoneNumber: "0712 345 678" },
        ctx,
      ),
    ).toEqual({
      data: {
        name: "W",
        email: "w@example.test",
        phoneNumber: "+254712345678",
      },
    });
  });

  it("tells someone signing up that the number is already used, whichever way they typed it", async () => {
    const { ctx, looked } = asking({ id: "holder" });
    await expect(
      beforeUserCreated({ name: "W", phoneNumber: "0712 345 678" }, ctx),
    ).rejects.toMatchObject({
      statusCode: 400,
      body: { code: "PHONE_NUMBER_TAKEN", message: PHONE_TAKEN_MESSAGE },
    });
    // It looked for the number as it is stored, on the account's number.
    expect(looked).toEqual([
      {
        model: "user",
        where: [{ field: "phoneNumber", value: "+254712345678" }],
      },
    ]);
  });

  it("has nobody to tell outside a request, and leaves a duplicate to the database", async () => {
    expect(
      await beforeUserCreated({ name: "W", phoneNumber: "0712345678" }, null),
    ).toEqual({ data: { name: "W", phoneNumber: "+254712345678" } });
    await expect(
      beforeUserCreated({ name: "W", phoneNumber: "+14155550123" }, null),
    ).rejects.toMatchObject(refusal);
  });

  it("applies whichever way an account is made", async () => {
    const { auth, db } = makeAuth();
    const { internalAdapter } = await auth.$context;
    await expect(
      internalAdapter.createUser(
        {
          email: "us@example.test",
          name: "Overseas",
          emailVerified: true,
          phoneNumber: "+14155550123",
          phoneNumberVerified: true,
        },
        { method: "email-password" },
      ),
    ).rejects.toThrow();
    expect(db.user).toHaveLength(0);

    await internalAdapter.createUser(
      {
        email: "ke@example.test",
        name: "Wanjiru",
        emailVerified: true,
        phoneNumber: "0712 345 678",
        // better-auth only keeps a number that has been confirmed.
        phoneNumberVerified: true,
      },
      { method: "email-password" },
    );
    expect(storedNumbers(db)).toEqual(["+254712345678"]);
  });
});

describe("the rule when an account's details are changed", () => {
  const refusal = {
    statusCode: 400,
    body: { code: "INVALID_PHONE_NUMBER", message: KENYAN_MOBILE_MESSAGE },
  };

  it("has nothing to check when the number isn't being changed", async () => {
    expect(await beforeUserUpdated({ name: "New name" })).toBeUndefined();
    expect(await beforeUserUpdated({})).toBeUndefined();
    // A change that mentions the number without giving one is not a change to it.
    expect(
      await beforeUserUpdated({ name: "New name", phoneNumber: undefined }),
    ).toBeUndefined();
  });

  it("keeps a new Kenyan number in the stored form, with the rest of the change as it was", async () => {
    expect(
      await beforeUserUpdated({
        name: "New name",
        phoneNumber: "0722 000 111",
      }),
    ).toEqual({
      data: { name: "New name", phoneNumber: "+254722000111" },
    });
  });

  it("refuses a number that isn't a Kenyan mobile, isn't text, or is empty", async () => {
    for (const phoneNumber of [
      "+14155550123",
      "0212345678",
      "",
      null,
      254712345678,
      false,
    ]) {
      await expect(
        beforeUserUpdated({ phoneNumber }),
        String(phoneNumber),
      ).rejects.toMatchObject(refusal);
    }
  });
});

describe("the real sign-in setup", () => {
  // These tests build their own better-auth from `createSignInRules`. That only
  // means something if the real one is built from it too.
  const source = readFileSync(new URL("./auth.ts", import.meta.url), "utf8");

  it("uses the same rules as these tests", () => {
    expect(source).toContain("createSignInRules(");
    expect(source).toContain("...rules.options");
    expect(source).toContain("rules.phonePlugin");
  });

  it("has no hooks of its own that could replace them", () => {
    expect(source).not.toMatch(/databaseHooks/);
    expect(source).not.toMatch(/\bhooks:/);
  });

  it("gets its phone plugin only from the rules, which hold its doors shut", () => {
    // A second `phoneNumber(...)` would bring back the routes the rules close.
    expect(source).not.toMatch(/\bphoneNumber\(/);
    expect(source).not.toMatch(/sendOTP/);
  });
});
