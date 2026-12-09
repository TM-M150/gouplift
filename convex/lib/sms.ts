// Sending a text message through Africa's Talking, for the confirmation codes
// that prove a phone number belongs to the person who gave it.
//
// Like sendEmail, it never throws: every outcome comes back as a value, so the
// caller can tell the person what happened.
//
// Setup (set with `npx convex env set`):
//   AFRICASTALKING_USERNAME   the application's username. "sandbox" sends to
//                             Africa's Talking's simulator instead of a phone.
//   AFRICASTALKING_API_KEY    the API key made for that application.
//   AFRICASTALKING_SENDER_ID  optional: a registered sender name or short code.
//                             Without one, messages go out from Africa's
//                             Talking's shared sender, and a number that has
//                             switched off messages from businesses is refused
//                             (UserInBlacklist, 406). A registered sender ID is
//                             the lasting fix.

const LIVE_URL = "https://api.africastalking.com/version1/messaging";
const SANDBOX_URL = "https://api.sandbox.africastalking.com/version1/messaging";
export const SANDBOX_USERNAME = "sandbox";

// A request that hasn't answered in this long counts as a failed attempt.
const REQUEST_TIMEOUT_MS = 15_000;

// Why a message was refused, when the cause is known and someone can act on it.
export type SmsFailureReason =
  // The number has switched off messages from businesses. The person can fix it.
  | "opted_out"
  // Africa's Talking doesn't accept the sender ID we send from. We can fix it.
  | "sender_not_accepted"
  // The Africa's Talking balance has run out. We can fix it.
  | "out_of_credit";

export type SmsOutcome =
  | { kind: "sent"; messageId?: string }
  | {
      kind: "failed";
      // Worth asking again in a moment: the provider or the network had a
      // problem. Not worth it: the number was refused, or texting isn't set up.
      retryable: boolean;
      reason?: SmsFailureReason;
      error: string;
    };

export interface SmsConfig {
  username: string;
  apiKey: string;
  senderId?: string;
}

/** The settings, or null when texting isn't set up. */
export function readSmsConfig(
  env: Record<string, string | undefined> = process.env,
): SmsConfig | null {
  const username = env.AFRICASTALKING_USERNAME?.trim();
  const apiKey = env.AFRICASTALKING_API_KEY?.trim();
  if (!username || !apiKey) return null;
  const senderId = env.AFRICASTALKING_SENDER_ID?.trim();
  return { username, apiKey, ...(senderId ? { senderId } : {}) };
}

// Africa's Talking answers each recipient with a status code. 100 (processed),
// 101 (sent) and 102 (queued) mean the message is on its way; the rest are
// refusals.
const ACCEPTED = new Set([100, 101, 102]);
// Refusals that are the provider's side, so trying again can work: 500
// (internal error), 501 (gateway error), 502 (rejected by the gateway).
const TRY_AGAIN = new Set([500, 501, 502]);

// Refusals with a known cause, and what to do about each. The hint goes in the
// log, where whoever runs GoUplift reads it.
const KNOWN_REFUSALS: Record<number, { reason: SmsFailureReason; hint: string }> =
  {
    406: {
      reason: "opted_out",
      hint: "The number has switched off messages from businesses. A registered sender ID is the lasting fix.",
    },
    402: {
      reason: "sender_not_accepted",
      hint: "Check AFRICASTALKING_SENDER_ID: it has to be approved for this account.",
    },
    405: {
      reason: "out_of_credit",
      hint: "Top up the Africa's Talking balance.",
    },
  };

// What goes in the log. Short, and never the recipient's number or the code.
function describeError(text: string, to: string, message: string): string {
  const scrubbed = text
    .split(to)
    .join("[number]")
    .split(message)
    .join("[message]")
    .replace(/\s+/g, " ")
    .trim();
  return scrubbed.length > 300 ? `${scrubbed.slice(0, 297)}...` : scrubbed;
}

/** Sends one text to one number given as +254XXXXXXXXX. Never throws. */
export async function sendSms(
  input: { to: string; message: string },
  config: SmsConfig | null = readSmsConfig(),
): Promise<SmsOutcome> {
  if (!config) {
    return {
      kind: "failed",
      retryable: false,
      error:
        "Texting isn't set up. Set AFRICASTALKING_USERNAME and AFRICASTALKING_API_KEY with `npx convex env set`.",
    };
  }

  const body = new URLSearchParams({
    username: config.username,
    to: input.to,
    message: input.message,
    // Africa's Talking's default, set explicitly.
    bulkSMSMode: "1",
  });
  if (config.senderId) body.set("from", config.senderId);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(
      config.username === SANDBOX_USERNAME ? SANDBOX_URL : LIVE_URL,
      {
        method: "POST",
        headers: {
          apiKey: config.apiKey,
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
        signal: controller.signal,
      },
    );
  } catch (error) {
    return {
      kind: "failed",
      retryable: true,
      error: controller.signal.aborted
        ? "Africa's Talking did not answer in time."
        : describeError(
            error instanceof Error ? error.message : "Request failed",
            input.to,
            input.message,
          ),
    };
  } finally {
    clearTimeout(timer);
  }

  const text = await response.text().catch(() => "");

  if (!response.ok) {
    return {
      kind: "failed",
      retryable: response.status === 429 || response.status >= 500,
      error: `Africa's Talking answered ${response.status}: ${describeError(text, input.to, input.message)}`,
    };
  }

  const recipient = firstRecipient(text);
  if (!recipient) {
    return {
      kind: "failed",
      retryable: false,
      error: `Africa's Talking's answer wasn't understood: ${describeError(text, input.to, input.message)}`,
    };
  }
  if (!ACCEPTED.has(recipient.statusCode)) {
    const known = KNOWN_REFUSALS[recipient.statusCode];
    return {
      kind: "failed",
      retryable: TRY_AGAIN.has(recipient.statusCode),
      ...(known ? { reason: known.reason } : {}),
      error: `Africa's Talking refused the message: ${recipient.status} (${recipient.statusCode}).${known ? ` ${known.hint}` : ""}`,
    };
  }
  return { kind: "sent", messageId: recipient.messageId };
}

interface Recipient {
  statusCode: number;
  status: string;
  messageId?: string;
}

/** The answer for the one number we sent to, or null if it isn't in the shape we expect. */
function firstRecipient(text: string): Recipient | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  const recipients = (
    parsed as { SMSMessageData?: { Recipients?: unknown } } | null
  )?.SMSMessageData?.Recipients;
  if (!Array.isArray(recipients) || recipients.length === 0) return null;
  const first = recipients[0] as Record<string, unknown> | null;
  if (!first || typeof first.statusCode !== "number") return null;
  return {
    statusCode: first.statusCode,
    status: typeof first.status === "string" ? first.status : "Unknown",
    messageId: typeof first.messageId === "string" ? first.messageId : undefined,
  };
}

/** The text of a confirmation code message. */
export function confirmationCodeMessage(code: string, minutes: number): string {
  return `Your GoUplift code is ${code}. It expires in ${minutes} minutes. Never share it with anyone.`;
}
