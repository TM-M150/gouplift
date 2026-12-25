import { constantTimeEqual, toHex } from "./webhookSignature";

// Checking that a notification really came from Paystack, and reading it.
// (https://paystack.com/docs/payments/webhooks/)
//
// Paystack signs every notification two ways while it moves people over:
//
//   Paystack-Signature: t=<unix seconds>,v1=<key id>:<hex>
//     HMAC-SHA512 of "<t>.<raw body>", keyed with the webhook signing secret
//     (the whole "whsec_..." string from the dashboard). The timestamp is in
//     the signed text, so a captured request can't be replayed later.
//
//   X-Paystack-Signature: <hex>          (deprecated)
//     HMAC-SHA512 of the raw body, keyed with the API secret key. No
//     timestamp, so nothing stops a replay.
//
// One rule decides which to use: once PAYSTACK_WEBHOOK_SIGNING_SECRET is set,
// only the newer header counts, and the older one is not looked at, so a
// stripped header can't talk the check down to the weaker scheme. Without it,
// the older header is checked against the secret key.
//
// Either way the signature is only the first lock. The notification is then
// checked with Paystack itself before any money is recorded (see
// paystackWebhook.ts), so a notification can start the check, never decide it.

export const PAYSTACK_SIGNATURE_TOLERANCE_SECONDS = 300;

const encoder = new TextEncoder();

async function hmacSha512Hex(
  secret: string,
  message: Uint8Array<ArrayBuffer>,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"],
  );
  return toHex(await crypto.subtle.sign("HMAC", key, message));
}

const HEX_SHA512 = /^[0-9a-f]{128}$/;

/**
 * Reads `t=<seconds>,v1=<key id>:<hex>`. During a change of secret Paystack
 * sends two v1 values, one per secret. Anything it adds later is ignored.
 * Null when there is no usable timestamp (or more than one) or no usable
 * signature.
 */
export function parseSignatureHeader(
  header: string,
): { timestamp: number; signatures: string[] } | null {
  let timestamp: number | null = null;
  const signatures: string[] = [];

  for (const part of header.split(",")) {
    const separator = part.indexOf("=");
    if (separator === -1) continue;
    const name = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();

    if (name === "t") {
      if (timestamp !== null || !/^\d{1,12}$/.test(value)) return null;
      timestamp = Number(value);
    } else if (name === "v1") {
      const colon = value.indexOf(":");
      if (colon === -1) continue;
      const signature = value.slice(colon + 1);
      if (HEX_SHA512.test(signature)) signatures.push(signature);
    }
  }

  if (timestamp === null || signatures.length === 0) return null;
  return { timestamp, signatures };
}

export type SignatureCheck =
  | { valid: true; scheme: "signed" | "legacy" }
  | {
      valid: false;
      // not_configured is our fault and raises an error alert; the others are
      // the notification's, and raise a warning.
      reason: "not_configured" | "missing" | "malformed" | "stale" | "mismatch";
      detail: string;
    };

export async function verifyPaystackSignature(input: {
  /** The bytes as they arrived: never a parsed and re-written copy. */
  rawBody: Uint8Array<ArrayBuffer>;
  /** Paystack-Signature */
  signedHeader: string | null;
  /** X-Paystack-Signature */
  legacyHeader: string | null;
  signingSecret: string | null;
  secretKey: string | null;
  nowMs: number;
}): Promise<SignatureCheck> {
  const { rawBody, signedHeader, legacyHeader, signingSecret, secretKey } =
    input;

  if (signingSecret) {
    if (!signedHeader) {
      return {
        valid: false,
        reason: "missing",
        detail:
          "There was no Paystack-Signature header. PAYSTACK_WEBHOOK_SIGNING_SECRET is set, so only that header is accepted.",
      };
    }
    const parsed = parseSignatureHeader(signedHeader);
    if (!parsed) {
      return {
        valid: false,
        reason: "malformed",
        detail: "The Paystack-Signature header couldn't be read.",
      };
    }
    const ageSeconds = Math.abs(input.nowMs / 1000 - parsed.timestamp);
    if (ageSeconds > PAYSTACK_SIGNATURE_TOLERANCE_SECONDS) {
      return {
        valid: false,
        reason: "stale",
        detail: `The signature was made ${Math.round(ageSeconds)} seconds from now; more than ${PAYSTACK_SIGNATURE_TOLERANCE_SECONDS} is refused.`,
      };
    }
    const signed = new Uint8Array(
      encoder.encode(`${parsed.timestamp}.`).length + rawBody.length,
    );
    signed.set(encoder.encode(`${parsed.timestamp}.`), 0);
    signed.set(rawBody, signed.length - rawBody.length);
    const expected = await hmacSha512Hex(signingSecret, signed);
    return parsed.signatures.some((candidate) =>
      constantTimeEqual(candidate, expected),
    )
      ? { valid: true, scheme: "signed" }
      : {
          valid: false,
          reason: "mismatch",
          detail:
            "The Paystack-Signature didn't match. Check that PAYSTACK_WEBHOOK_SIGNING_SECRET is the signing secret for the same mode (test or live).",
        };
  }

  if (secretKey) {
    if (!legacyHeader) {
      // Paystack sent only the newer header: we have nothing to check it with.
      return signedHeader
        ? {
            valid: false,
            reason: "not_configured",
            detail:
              "Paystack signed this with a signing secret, but PAYSTACK_WEBHOOK_SIGNING_SECRET isn't set.",
          }
        : {
            valid: false,
            reason: "missing",
            detail: "There was no signature header.",
          };
    }
    const expected = await hmacSha512Hex(secretKey, rawBody);
    return constantTimeEqual(legacyHeader.trim().toLowerCase(), expected)
      ? { valid: true, scheme: "legacy" }
      : {
          valid: false,
          reason: "mismatch",
          detail:
            "The X-Paystack-Signature didn't match. Check that PAYSTACK_SECRET_KEY is the key for the same mode (test or live) as the webhook address.",
        };
  }

  return {
    valid: false,
    reason: "not_configured",
    detail:
      "Neither PAYSTACK_SECRET_KEY nor PAYSTACK_WEBHOOK_SIGNING_SECRET is set.",
  };
}

export interface PaystackEvent {
  event: string;
  data: Record<string, unknown>;
}

/** `{ event, data }`, or null when the body isn't that. */
export function parsePaystackEvent(body: string): PaystackEvent | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const { event, data } = parsed as { event?: unknown; data?: unknown };
  if (typeof event !== "string" || !event) return null;
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    return null;
  }
  return { event, data: data as Record<string, unknown> };
}
