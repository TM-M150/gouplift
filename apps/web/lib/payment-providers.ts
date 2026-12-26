// Small rules for the donate form and the page donors return to, kept out of
// the components so they can be tested.

/**
 * Whether the donate form offers Paystack beside SasaPay, for trying it out.
 *
 * Everywhere except the live site (local development and Vercel previews) it
 * is there by default. On the live site it is hidden until
 * NEXT_PUBLIC_PAYSTACK_TEST_SWITCH is set to "true", so real donors aren't
 * offered a payment method that hasn't been tested. "false" hides it anywhere.
 */
export function showPaystackSwitch(env: {
  appEnv: string | undefined;
  override: string | undefined;
}): boolean {
  const override = env.override?.trim().toLowerCase();
  if (override === "true") return true;
  if (override === "false") return false;
  return env.appEnv !== "production";
}

/**
 * The donation id from the page address's `donation` value, or null if there
 * isn't one. Paystack adds its own `trxref` and `reference` to the address it
 * sends the donor back to, and may do it with a second "?" when the address
 * already has one, which would make the value "<id>?trxref=...". Convex ids are
 * letters and digits only, so only the leading run of those is taken.
 */
export function donationIdFromParam(value: string | undefined): string | null {
  const leading = /^[a-z0-9]+/i.exec(value ?? "")?.[0];
  return leading && leading.length >= 10 ? leading : null;
}
