// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  afterConfirmationPath,
  verifyPhoneHref,
} from "@gouplift/shared/verify-phone";
import { codeFailureMessage, formatKenyanMobile } from "@gouplift/shared/phone";
import { safeNextPath } from "@gouplift/shared/safe-redirect";
import { parsePendingPhone } from "./pending-phone";

describe("sending someone to confirm their number", () => {
  it("remembers where they were going", () => {
    expect(verifyPhoneHref("/fundraiser-form")).toBe(
      "/verify-phone?next=%2Ffundraiser-form",
    );
    expect(verifyPhoneHref("/fundraiser/abc?ref=wa#comments")).toBe(
      "/verify-phone?next=%2Ffundraiser%2Fabc%3Fref%3Dwa%23comments",
    );
  });

  it("goes without a way back when there isn't a safe one", () => {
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
    for (const next of [
      null,
      "",
      "https://evil.example",
      "//evil",
      "/verify-phone",
    ]) {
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
        JSON.stringify({
          phoneNumber: "+254712345678",
          sentAt: 1_700_000_000_000,
        }),
      ),
    ).toEqual({ phoneNumber: "+254712345678", sentAt: 1_700_000_000_000 });
    expect(
      parsePendingPhone(
        JSON.stringify({ phoneNumber: "0712345678", sentAt: null }),
      ),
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
      parsePendingPhone(
        JSON.stringify({ phoneNumber: "+254712345678", sentAt: "now" }),
      ),
    ).toEqual({ phoneNumber: "+254712345678", sentAt: null });
  });
});

describe("telling someone their code was turned down", () => {
  it("says what happened for the codes that can go wrong", () => {
    expect(
      codeFailureMessage({ code: "INVALID_OTP", message: "Invalid OTP" }),
    ).toMatch(/isn't right/);
    for (const code of ["OTP_EXPIRED", "OTP_NOT_FOUND"]) {
      expect(codeFailureMessage({ code, message: "OTP expired" })).toMatch(
        /run out/,
      );
    }
    expect(
      codeFailureMessage({
        code: "TOO_MANY_ATTEMPTS",
        message: "Too many attempts",
      }),
    ).toMatch(/Too many wrong tries/);
  });

  it("keeps the message it came with for anything else", () => {
    expect(
      codeFailureMessage({
        code: "TOO_MANY_REQUESTS",
        message: "Too many tries. Please try again in 5 minutes.",
      }),
    ).toBe("Too many tries. Please try again in 5 minutes.");
  });

  it("never shows better-auth's own wording for a wrong code", () => {
    expect(
      codeFailureMessage({ code: "INVALID_OTP", message: "Invalid OTP" }),
    ).not.toMatch(/OTP/);
    expect(
      codeFailureMessage({ code: "OTP_EXPIRED", message: "OTP expired" }),
    ).not.toMatch(/OTP/);
  });

  it("has something to say even with nothing to go on", () => {
    expect(codeFailureMessage(null)).toMatch(/didn't work/);
    expect(codeFailureMessage({})).toMatch(/didn't work/);
  });
});
