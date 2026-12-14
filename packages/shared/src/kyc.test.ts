import { describe, expect, it } from "vitest";
import { tierNeededForAmount, tierPayoutLimitKes } from "./kyc";

describe("the level an amount needs", () => {
  it("is Level 1 up to its limit, and Level 2 above it", () => {
    const one = tierPayoutLimitKes(1);
    expect(tierNeededForAmount(1)).toBe(1);
    expect(tierNeededForAmount(one)).toBe(1);
    expect(tierNeededForAmount(one + 1)).toBe(2);
  });

  it("is Level 2 up to its limit, and 3 (extra checks) above it", () => {
    const two = tierPayoutLimitKes(2);
    expect(tierNeededForAmount(two)).toBe(2);
    expect(tierNeededForAmount(two + 1)).toBe(3);
  });
});
