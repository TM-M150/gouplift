import { describe, expect, it } from "vitest";
import {
  PASSWORD_RESET_LINK_LIFETIME,
  PASSWORD_RESET_LINK_MINUTES,
  PASSWORD_RESET_SAVE_FAILED_MESSAGE,
  passwordResetFailure,
} from "./password-reset";

describe("the reset link's lifetime", () => {
  // The words and the setting are two spellings of one fact.
  it("is the same in words and in minutes", () => {
    expect(PASSWORD_RESET_LINK_MINUTES % 60).toBe(0);
    const hours = PASSWORD_RESET_LINK_MINUTES / 60;
    expect(PASSWORD_RESET_LINK_LIFETIME).toBe(
      hours === 1 ? "1 hour" : `${hours} hours`,
    );
  });
});

describe("passwordResetFailure", () => {
  it("says a bad link needs a new one", () => {
    const result = passwordResetFailure({
      code: "INVALID_TOKEN",
      message: "Invalid token",
    });
    expect(result.linkExpired).toBe(true);
    expect(result.message).toContain("expired or was already used");
    expect(result.message).toContain(PASSWORD_RESET_LINK_LIFETIME);
    expect(result.message).not.toContain("Invalid token");
  });

  it("keeps the server's own words for anything else", () => {
    expect(
      passwordResetFailure({
        code: "PASSWORD_TOO_SHORT",
        message: "Password too short",
      }),
    ).toEqual({ message: "Password too short", linkExpired: false });
  });

  it("has words of its own when the server said nothing", () => {
    for (const failure of [null, undefined, {}, { message: "" }]) {
      expect(passwordResetFailure(failure)).toEqual({
        message: PASSWORD_RESET_SAVE_FAILED_MESSAGE,
        linkExpired: false,
      });
    }
  });
});
