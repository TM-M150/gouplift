// Small helpers for the verification form (components/web/kyc). Plain
// functions so they can be tested without a browser.

/**
 * What was typed in an amount box, as a number. Commas and spaces are fine to
 * type. Anything that isn't a plain number becomes NaN, which the form's rules
 * report as a missing amount.
 */
export function parseAmount(text: string): number {
  const cleaned = text.replace(/[,\s]/g, "");
  return /^\d+(\.\d+)?$/.test(cleaned) ? Number(cleaned) : Number.NaN;
}

/** 50000 as "50,000", for putting back in the box once it is left. */
export function groupDigits(amount: number): string {
  return String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

type Issue = { path: PropertyKey[]; message: string };

/** The first message for each field, keyed by the field's name. */
export function fieldErrors(issues: readonly Issue[]): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const field = String(issue.path[0] ?? "");
    if (field && !(field in errors)) errors[field] = issue.message;
  }
  return errors;
}

/** The first of `order` that has an error, so the form can take the person to it. */
export function firstWithError(
  errors: Record<string, string>,
  order: readonly string[],
): string | null {
  return order.find((field) => field in errors) ?? null;
}
