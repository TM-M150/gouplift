import { roundMoney } from "@gouplift/shared/payouts";

// Talking to Paystack (https://paystack.com/docs/api/). Only actions can use
// this, because it calls fetch. It holds the three things every Paystack call
// needs, so the checkout, the notification handler and later the payouts don't
// each redo them:
//
//  - amounts: Paystack counts in the smallest unit, so KES 250 is sent as 25000;
//  - the key: read once, checked for being a secret key, and never put in an
//    error message or an alert;
//  - errors: one error type that says whether trying again could help.
//
// There is no timeout of our own on the request: Convex ends an action that
// runs too long, the same as for the SasaPay and PayPal calls.

export const PAYSTACK_API_URL = "https://api.paystack.co";

/** KES 250 becomes 25000. Whole cents only: anything finer is rounded off. */
export function toPaystackAmount(kes: number): number {
  if (!Number.isFinite(kes) || kes <= 0) {
    throw new Error("A Paystack amount must be greater than 0.");
  }
  return Math.round(kes * 100);
}

/** What Paystack reports back (25000), as shillings (250). */
export function fromPaystackAmount(subunits: number): number {
  if (!Number.isFinite(subunits) || subunits < 0) {
    throw new Error("A Paystack amount must be zero or more.");
  }
  return roundMoney(subunits / 100);
}

export type PaystackMode = "test" | "live";

/**
 * Whether a key is a test or a live secret key. Anything else, including the
 * public key (pk_...) that is easy to paste by mistake, is neither.
 */
export function paystackKeyMode(key: string): PaystackMode | null {
  if (key.startsWith("sk_test_") && key.length > "sk_test_".length) {
    return "test";
  }
  if (key.startsWith("sk_live_") && key.length > "sk_live_".length) {
    return "live";
  }
  return null;
}

export interface PaystackConfig {
  secretKey: string;
  mode: PaystackMode;
}

/** The key from the environment, or null when it is missing or not a secret key. */
export function getPaystackConfig(): PaystackConfig | null {
  const secretKey = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!secretKey) return null;
  const mode = paystackKeyMode(secretKey);
  return mode ? { secretKey, mode } : null;
}

/** Callers turn this into a PAYSTACK_NOT_CONFIGURED alert. */
export class PaystackNotConfiguredError extends Error {
  constructor() {
    super(
      "PAYSTACK_SECRET_KEY is missing or isn't a secret key — set it with `npx convex env set PAYSTACK_SECRET_KEY <key>`.",
    );
    this.name = "PaystackNotConfiguredError";
  }
}

export class PaystackError extends Error {
  /** The HTTP status, or null when there was no answer at all. */
  readonly httpStatus: number | null;
  /**
   * Whether the same request could work later: Paystack was unreachable,
   * busy, or broken, as opposed to refusing the request itself.
   */
  readonly retryable: boolean;

  constructor(
    message: string,
    options: { httpStatus: number | null; retryable: boolean },
  ) {
    super(message);
    this.name = "PaystackError";
    this.httpStatus = options.httpStatus;
    this.retryable = options.retryable;
  }
}

function isRetryableStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500;
}

/**
 * Calls Paystack and returns what it sent in `data`, passed through `parse`,
 * which must throw if the shape isn't what the caller expects. An answer that
 * is in the wrong shape is an error here, not a surprise later.
 *
 * Error messages carry Paystack's own explanation and the HTTP status, and
 * nothing from the request: it holds a donor's email address and phone number.
 */
export async function paystackRequest<T>(
  path: string,
  parse: (data: unknown) => T,
  options: { method?: "GET" | "POST"; body?: unknown } = {},
): Promise<T> {
  if (!path.startsWith("/")) {
    throw new Error("A Paystack path starts with a slash.");
  }
  const config = getPaystackConfig();
  if (!config) throw new PaystackNotConfiguredError();

  const hasBody = options.body !== undefined;
  let response: Response;
  try {
    response = await fetch(`${PAYSTACK_API_URL}${path}`, {
      method: options.method ?? (hasBody ? "POST" : "GET"),
      headers: {
        Authorization: `Bearer ${config.secretKey}`,
        ...(hasBody ? { "Content-Type": "application/json" } : {}),
      },
      body: hasBody ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new PaystackError("Couldn't reach Paystack.", {
      httpStatus: null,
      retryable: true,
    });
  }

  // Paystack answers with { status, message, data }, also on errors. A proxy
  // or an outage can answer with a web page instead.
  let envelope: { status?: unknown; message?: unknown; data?: unknown } | null;
  try {
    envelope = await response.json();
  } catch {
    envelope = null;
  }

  const explanation =
    typeof envelope?.message === "string" && envelope.message
      ? envelope.message
      : "no explanation";

  if (!response.ok || envelope?.status !== true) {
    throw new PaystackError(
      `Paystack refused the request (${response.status}): ${explanation}`,
      {
        httpStatus: response.status,
        // A 200 that says it failed is Paystack declining, not a glitch.
        retryable: isRetryableStatus(response.status),
      },
    );
  }

  try {
    return parse(envelope.data);
  } catch {
    throw new PaystackError("Paystack's answer wasn't in the expected shape.", {
      httpStatus: response.status,
      retryable: false,
    });
  }
}
