// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  afterConfirmationPath,
  isOpenToUnconfirmed,
  needsPhoneConfirmation,
  phoneGateRedirect,
  verifyPhoneHref,
} from "../lib/phone-gate";
import { codeFailureMessage, formatKenyanMobile } from "../lib/phone";
import { safeNextPath } from "../lib/safe-redirect";
import { parsePendingPhone } from "../lib/pending-phone";

describe("who still has to confirm their number", () => {
  it("is anyone signed in whose number isn't confirmed", () => {
    expect(needsPhoneConfirmation({ phoneNumberVerified: false })).toBe(true);
    expect(needsPhoneConfirmation({ phoneNumberVerified: null })).toBe(true);
    // An older account that says nothing about it.
    expect(needsPhoneConfirmation({})).toBe(true);
  });

  it("is nobody who has confirmed it, and nobody who isn't signed in", () => {
    expect(needsPhoneConfirmation({ phoneNumberVerified: true })).toBe(false);
    expect(needsPhoneConfirmation(null)).toBe(false);
    expect(needsPhoneConfirmation(undefined)).toBe(false);
  });
});

describe("pages open without a confirmed number", () => {
  it.each([
    "/verify-phone",
    "/sign-in",
    "/sign-up",
    "/forgot-password",
    "/reset-password",
    "/email-confirmed",
    "/terms",
    "/privacy",
    "/help",
    "/trust",
    "/unsubscribe/abc123",
    "/unsubscribe/comments/abc123",
    "/embed/organizations/kajiado-youth-trust",
  ])("%s", (path) => {
    expect(isOpenToUnconfirmed(path)).toBe(true);
  });

  it.each([
    "/",
    "/profile",
    "/fundraisers",
    "/fundraiser/abc",
    "/fundraiser-form",
    "/organizations",
    "/organizations/new",
    "/payouts",
    "/withdrawals",
    "/admin",
    "/admin/payouts",
    // Only the page itself and what is under it, not anything that starts alike.
    "/terms-of-trade",
    "/helpful",
    "/verify-phone-now",
  ])("%s is not", (path) => {
    expect(isOpenToUnconfirmed(path)).toBe(false);
  });
});

describe("sending someone to confirm their number", () => {
  const unconfirmed = { phoneNumberVerified: false };

  it("sends an unconfirmed account to the confirm page, and remembers where it was", () => {
    expect(phoneGateRedirect({ pathname: "/profile", user: unconfirmed })).toBe(
      "/verify-phone?next=%2Fprofile",
    );
    expect(
      phoneGateRedirect({
        pathname: "/fundraiser/abc",
        rest: "?ref=wa#comments",
        user: unconfirmed,
      }),
    ).toBe("/verify-phone?next=%2Ffundraiser%2Fabc%3Fref%3Dwa%23comments");
  });

  it("leaves a confirmed account, and nobody signed in, where they are", () => {
    expect(
      phoneGateRedirect({ pathname: "/profile", user: { phoneNumberVerified: true } }),
    ).toBeNull();
    expect(phoneGateRedirect({ pathname: "/profile", user: null })).toBeNull();
  });

  it("leaves an unconfirmed account alone on an open page, so there is no loop", () => {
    for (const pathname of ["/verify-phone", "/sign-in", "/terms"]) {
      expect(phoneGateRedirect({ pathname, user: unconfirmed })).toBeNull();
    }
  });

  it("starts the confirm page's own address without a way back when there isn't a safe one", () => {
    expect(verifyPhoneHref(null)).toBe("/verify-phone");
    expect(verifyPhoneHref("https://evil.example/")).toBe("/verify-phone");
    expect(verifyPhoneHref("//evil.example")).toBe("/verify-phone");
    expect(verifyPhoneHref("/verify-phone")).toBe("/verify-phone");
    expect(verifyPhoneHref("/sign-in")).toBe("/verify-phone");
  });
});

describe("where to go once the number is confirmed", () => {
  it("goes back to where the person was", () => {
    expect(afterConfirmationPath("/fundraiser/abc?ref=wa#comments")).toBe(
      "/fundraiser/abc?ref=wa#comments",
    );
  });

  it("goes to the profile when there is nowhere safe to go back to", () => {
    for (const next of [null, "", "https://evil.example", "//evil", "/verify-phone"]) {
      expect(afterConfirmationPath(next)).toBe("/profile");
    }
    expect(safeNextPath("/verify-phone")).toBe("/profile");
  });
});

describe("showing a number back to someone", () => {
  it("spaces a Kenyan mobile number in threes", () => {
    expect(formatKenyanMobile("+254712345678")).toBe("+254 712 345 678");
  });

  it("leaves anything else as it is", () => {
    expect(formatKenyanMobile("0712345678")).toBe("0712345678");
    expect(formatKenyanMobile("+14155550123")).toBe("+14155550123");
    expect(formatKenyanMobile("")).toBe("");
  });
});

describe("the number kept between sign-up and the code page", () => {
  it("reads back what was kept", () => {
    expect(
      parsePendingPhone(
        JSON.stringify({ phoneNumber: "+254712345678", sentAt: 1_700_000_000_000 }),
      ),
    ).toEqual({ phoneNumber: "+254712345678", sentAt: 1_700_000_000_000 });
    expect(
      parsePendingPhone(JSON.stringify({ phoneNumber: "0712345678", sentAt: null })),
    ).toEqual({ phoneNumber: "0712345678", sentAt: null });
  });

  it("ignores anything that isn't the shape it was kept in", () => {
    for (const raw of [
      null,
      "",
      "not json",
      "null",
      "42",
      JSON.stringify({}),
      JSON.stringify({ phoneNumber: 712345678 }),
    ]) {
      expect(parsePendingPhone(raw), String(raw)).toBeNull();
    }
  });

  it("treats a send time that isn't a number as no code sent", () => {
    expect(
      parsePendingPhone(JSON.stringify({ phoneNumber: "+254712345678", sentAt: "now" })),
    ).toEqual({ phoneNumber: "+254712345678", sentAt: null });
  });
});

describe("telling someone their code was turned down", () => {
  it("says what happened for the codes that can go wrong", () => {
    expect(codeFailureMessage({ code: "INVALID_OTP", message: "Invalid OTP" })).toMatch(
      /isn't right/,
    );
    for (const code of ["OTP_EXPIRED", "OTP_NOT_FOUND"]) {
      expect(codeFailureMessage({ code, message: "OTP expired" })).toMatch(/run out/);
    }
    expect(
      codeFailureMessage({ code: "TOO_MANY_ATTEMPTS", message: "Too many attempts" }),
    ).toMatch(/Too many wrong tries/);
  });

  it("keeps the message it came with for anything else", () => {
    expect(
      codeFailureMessage({ code: "TOO_MANY_REQUESTS", message: "Too many tries. Please try again in 5 minutes." }),
    ).toBe("Too many tries. Please try again in 5 minutes.");
  });

  it("never shows better-auth's own wording for a wrong code", () => {
    expect(codeFailureMessage({ code: "INVALID_OTP", message: "Invalid OTP" })).not.toMatch(/OTP/);
    expect(codeFailureMessage({ code: "OTP_EXPIRED", message: "OTP expired" })).not.toMatch(/OTP/);
  });

  it("has something to say even with nothing to go on", () => {
    expect(codeFailureMessage(null)).toMatch(/didn't work/);
    expect(codeFailureMessage({})).toMatch(/didn't work/);
  });
});
