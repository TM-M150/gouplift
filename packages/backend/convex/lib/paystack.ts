import { roundMoney } from "@gouplift/shared/payouts";
import { SITE_URL } from "@gouplift/shared/site";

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

/**
 * Whether an address is the real site's. A test key must never take donations
 * there: a Paystack test payment "succeeds" without any money moving, so anyone
 * could credit a fundraiser with money that doesn't exist. Local development
 * and Vercel previews are other addresses, so testing carries on as before.
 */
export function isLiveSiteOrigin(origin: string): boolean {
  try {
    const host = (address: string) =>
      new URL(address).hostname.toLowerCase().replace(/^www\./, "");
    return host(origin) === host(SITE_URL);
  } catch {
    return false;
  }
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

// ---- Checking a payment -------------------------------------------------

/** What Paystack says about one payment, from "verify transaction". */
export interface PaystackCharge {
  /** Paystack's own number for it, kept as text. */
  id: string;
  /** The one we chose when the checkout started. */
  reference: string;
  /** success, failed, abandoned, pending, ongoing, ... as Paystack words it. */
  status: string;
  /** In Paystack's smallest unit: KES 250 is 25000. */
  amountSubunits: number;
  currency: string;
  channel: string | null;
  /** Paystack's own charge, in the smallest unit. */
  feesSubunits: number | null;
  paidAt: string | null;
  /** Paystack's words for why it failed, when it did. */
  gatewayResponse: string | null;
  /** Lower-case text that names the mobile network or the card, if any. */
  networkHint: string;
}

const asText = (value: unknown): string | null =>
  typeof value === "string" && value.length > 0 ? value : null;

/** Reads the `data` of verify transaction. Throws if it isn't one. */
export function parsePaystackCharge(data: unknown): PaystackCharge {
  if (typeof data !== "object" || data === null) {
    throw new Error("Not an object.");
  }
  const row = data as Record<string, unknown>;

  const id =
    typeof row.id === "number" || typeof row.id === "string"
      ? String(row.id)
      : null;
  const reference = asText(row.reference);
  const status = asText(row.status);
  const currency = asText(row.currency);
  const amount = row.amount;
  if (
    !id ||
    !reference ||
    !status ||
    !currency ||
    typeof amount !== "number" ||
    !Number.isInteger(amount) ||
    amount < 0
  ) {
    throw new Error("Missing id, reference, status, amount or currency.");
  }

  const fees = row.fees;
  const authorization =
    typeof row.authorization === "object" && row.authorization !== null
      ? (row.authorization as Record<string, unknown>)
      : {};

  return {
    id,
    reference,
    status,
    amountSubunits: amount,
    currency,
    channel: asText(row.channel),
    feesSubunits:
      typeof fees === "number" && Number.isInteger(fees) && fees >= 0
        ? fees
        : null,
    paidAt: asText(row.paid_at),
    gatewayResponse: asText(row.gateway_response),
    networkHint: [authorization.bank, authorization.brand]
      .filter((part): part is string => typeof part === "string")
      .join(" ")
      .toLowerCase(),
  };
}

/** Asks Paystack what became of a payment. The word of Paystack, not of a notification. */
export function verifyPaystackTransaction(
  reference: string,
): Promise<PaystackCharge> {
  return paystackRequest(
    `/transaction/verify/${encodeURIComponent(reference)}`,
    parsePaystackCharge,
  );
}

/**
 * How the donor paid, in the words the rest of the app uses. Paystack calls
 * both M-Pesa and Airtel Money "mobile_money", so those two are told apart by
 * the network it names; with no name, the method is left blank rather than
 * guessed, because it ends up on the donor's receipt.
 */
export function mapPaystackChannel(
  charge: Pick<PaystackCharge, "channel" | "networkHint">,
): "MPESA" | "AIRTEL_MONEY" | "CARD" | "BANK" | undefined {
  switch (charge.channel) {
    case "card":
    case "apple_pay":
      return "CARD";
    case "bank_transfer":
    case "bank":
      return "BANK";
    case "mobile_money":
      if (charge.networkHint.includes("airtel")) return "AIRTEL_MONEY";
      if (/m-?pesa/.test(charge.networkHint)) return "MPESA";
      return undefined;
    default:
      return undefined;
  }
}

// ---- Starting a payment -------------------------------------------------

/** The ways a donor can pay on Paystack's page: M-Pesa and Airtel Money, or a card. */
export const PAYSTACK_CHECKOUT_CHANNELS = ["mobile_money", "card"] as const;

/** What Paystack gives back when a payment is set up. */
export interface PaystackCheckoutSession {
  /** Where to send the donor to pay. */
  authorizationUrl: string;
  accessCode: string;
  /** The one we asked for. */
  reference: string;
}

/** Reads the `data` of initialize transaction. Throws if it isn't one. */
export function parsePaystackCheckoutSession(
  data: unknown,
): PaystackCheckoutSession {
  if (typeof data !== "object" || data === null) {
    throw new Error("Not an object.");
  }
  const row = data as Record<string, unknown>;
  const authorizationUrl = asText(row.authorization_url);
  const accessCode = asText(row.access_code);
  const reference = asText(row.reference);
  if (!authorizationUrl || !accessCode || !reference) {
    throw new Error("Missing authorization_url, access_code or reference.");
  }
  // The donor is sent to this address, so it must at least be a secure web
  // address and not, say, a script.
  if (new URL(authorizationUrl).protocol !== "https:") {
    throw new Error("The checkout address isn't https.");
  }
  return { authorizationUrl, accessCode, reference };
}

export interface PaystackCheckoutRequest {
  email: string;
  /** In shillings: 250 is sent as 25000. */
  amountKes: number;
  /** Ours, and the way every later notification finds the donation. */
  reference: string;
  /** Where the donor lands after paying. Paystack adds the reference to it. */
  returnUrl: string;
  /** Where the donor lands if they press Cancel on Paystack's page. */
  cancelUrl: string;
  /** Shown to staff beside the payment in the Paystack dashboard. */
  details: { label: string; key: string; value: string }[];
}

/**
 * Sets up a payment in shillings and returns the page to send the donor to.
 * Paystack's page asks for the phone number or card, so none is sent here.
 */
export async function initializePaystackTransaction(
  request: PaystackCheckoutRequest,
): Promise<PaystackCheckoutSession> {
  const session = await paystackRequest(
    "/transaction/initialize",
    parsePaystackCheckoutSession,
    {
      method: "POST",
      body: {
        email: request.email,
        amount: toPaystackAmount(request.amountKes),
        currency: "KES",
        reference: request.reference,
        channels: PAYSTACK_CHECKOUT_CHANNELS,
        callback_url: request.returnUrl,
        metadata: {
          cancel_action: request.cancelUrl,
          custom_fields: request.details.map((detail) => ({
            display_name: detail.label,
            variable_name: detail.key,
            value: detail.value,
          })),
        },
      },
    },
  );
  // Paystack answered about a different payment from the one we asked for.
  if (session.reference !== request.reference) {
    throw new PaystackError("Paystack set up a different payment reference.", {
      httpStatus: null,
      retryable: false,
    });
  }
  return session;
}
