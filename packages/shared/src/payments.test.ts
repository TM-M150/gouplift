import { describe, expect, it } from "vitest";
import {
  PAYMENT_PROVIDER_LABELS,
  PAYMENT_PROVIDERS,
  providerLabel,
} from "./payments";
import { PAYPAL_SETTLEMENT_DELAY_MS, settlesAt } from "./payouts";

describe("the providers", () => {
  it("has a label for every one", () => {
    for (const provider of PAYMENT_PROVIDERS) {
      expect(PAYMENT_PROVIDER_LABELS[provider].length).toBeGreaterThan(2);
    }
  });

  it("names Paystack as Paystack", () => {
    expect(providerLabel("PAYSTACK")).toBe("Paystack");
    expect(providerLabel("PAYPAL")).toBe("PayPal");
    expect(providerLabel("SASAPAY")).toBe("SasaPay");
  });

  it("treats a donation from before the provider was recorded as SasaPay", () => {
    expect(providerLabel(undefined)).toBe("SasaPay");
    expect(providerLabel(null)).toBe("SasaPay");
  });
});

describe("when a donation becomes withdrawable", () => {
  const completedAt = Date.UTC(2026, 11, 24, 9, 0);

  it("waits out the delay for PayPal", () => {
    expect(settlesAt("PAYPAL", completedAt)).toBe(
      completedAt + PAYPAL_SETTLEMENT_DELAY_MS,
    );
  });

  it.each(["SASAPAY", "PAYSTACK", undefined] as const)(
    "is at once for %s",
    (provider) => {
      expect(settlesAt(provider, completedAt)).toBe(completedAt);
    },
  );
});
