import { describe, expect, it } from "vitest";
import {
  LEGAL_ACCEPT_SIGN_UP_MESSAGE,
  LEGAL_UPDATED,
  LEGAL_VERSION,
  acceptedCurrentLegal,
  needsOthersConsent,
} from "./legal";
import { signUpSchema } from "./validations/auth";

describe("the version of the Terms and Privacy Policy", () => {
  it("is a date, and the date shown on the pages is the same day", () => {
    expect(LEGAL_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const shown = new Date(`${LEGAL_UPDATED} UTC`);
    expect(shown.toISOString().slice(0, 10)).toBe(LEGAL_VERSION);
  });

  it("counts only an agreement to the current version", () => {
    expect(acceptedCurrentLegal({ legalAcceptedVersion: LEGAL_VERSION })).toBe(
      true,
    );
    expect(acceptedCurrentLegal({ legalAcceptedVersion: "2020-01-01" })).toBe(
      false,
    );
    expect(acceptedCurrentLegal({})).toBe(false);
    expect(acceptedCurrentLegal(null)).toBe(false);
  });
});

describe("the sign-up form and the agreement box", () => {
  const input = {
    firstName: "Wanjiru",
    middleName: "",
    lastName: "Kamau",
    email: "wanjiru@example.test",
    password: "Sup3rsecret",
    confirmPassword: "Sup3rsecret",
  };

  it("accepts a ticked box", () => {
    expect(
      signUpSchema.safeParse({ ...input, acceptedLegal: true }).success,
    ).toBe(true);
  });

  it.each([false, undefined])(
    "turns away a box that is %s, saying what to do",
    (acceptedLegal) => {
      const parsed = signUpSchema.safeParse({ ...input, acceptedLegal });
      expect(parsed.success).toBe(false);
      if (!parsed.success && acceptedLegal === false) {
        expect(parsed.error.issues.map((issue) => issue.message)).toContain(
          LEGAL_ACCEPT_SIGN_UP_MESSAGE,
        );
        expect(parsed.error.issues[0].path).toEqual(["acceptedLegal"]);
      }
    },
  );
});

describe("who has to confirm they have someone's consent", () => {
  it("is a person raising money for someone else", () => {
    expect(needsOthersConsent("SOMEONE_ELSE")).toBe(true);
  });

  it.each(["SELF", "ORGANIZATION", "", "someone_else", "SOMEONE_ELSE "])(
    "is not %j",
    (beneficiaryType) => {
      expect(needsOthersConsent(beneficiaryType)).toBe(false);
    },
  );
});
