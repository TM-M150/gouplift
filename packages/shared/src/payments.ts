// The companies that take a donation on GoUplift's behalf. One list, used by
// the database (which providers a donation can record), the rule for when a
// donation becomes withdrawable (packages/shared/src/payouts.ts) and the
// screens that name the provider, so a new provider is added in one place.

export const PAYMENT_PROVIDERS = ["SASAPAY", "PAYPAL", "PAYSTACK"] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

export const PAYMENT_PROVIDER_LABELS: Record<PaymentProvider, string> = {
  SASAPAY: "SasaPay",
  PAYPAL: "PayPal",
  PAYSTACK: "Paystack",
};

/** A donation made before the provider was recorded was SasaPay. */
export function providerLabel(
  provider: PaymentProvider | null | undefined,
): string {
  return PAYMENT_PROVIDER_LABELS[provider ?? "SASAPAY"];
}
