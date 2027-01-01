import { describe, expect, it } from "vitest";
import { AGREEMENT_MAX_AGE_MS, isFreshAgreement } from "./legal-agreement";

describe("a note that the box was ticked", () => {
  const now = 1_800_000_000_000;

  it("counts when it is recent", () => {
    expect(isFreshAgreement(String(now - 1000), now)).toBe(true);
    expect(isFreshAgreement(String(now - AGREEMENT_MAX_AGE_MS), now)).toBe(
      true,
    );
  });

  it("stops counting after ten minutes, so it can't be pinned on a later sign-in", () => {
    expect(isFreshAgreement(String(now - AGREEMENT_MAX_AGE_MS - 1), now)).toBe(
      false,
    );
  });

  it.each([null, "", "yes", "NaN", "Infinity"])("ignores %j", (raw) => {
    expect(isFreshAgreement(raw, now)).toBe(false);
  });

  it("ignores a time in the future", () => {
    expect(isFreshAgreement(String(now + 60_000), now)).toBe(false);
  });
});
