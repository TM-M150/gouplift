import { describe, expect, it } from "vitest";
import {
  PAYSTACK_SIGNATURE_TOLERANCE_SECONDS,
  parsePaystackEvent,
  parseSignatureHeader,
  verifyPaystackSignature,
} from "./lib/paystackWebhook";

const encoder = new TextEncoder();
const NOW_MS = Date.UTC(2026, 11, 25, 6, 0, 0);
const NOW_S = NOW_MS / 1000;

const SIGNING_SECRET = "whsec_test_signing_secret";
const SECRET_KEY = "sk_test_the_api_key";

// Written here, not taken from the code under test, so the two can disagree.
async function hmacSha512Hex(secret: string, message: Uint8Array<ArrayBuffer>) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, message));
  return Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("");
}

const bytes = (text: string) => new Uint8Array(encoder.encode(text));

async function signedHeader(
  body: Uint8Array<ArrayBuffer>,
  options: { secret?: string; t?: number; keyId?: string } = {},
) {
  const t = options.t ?? NOW_S;
  const message = new Uint8Array([...encoder.encode(`${t}.`), ...body]);
  const hex = await hmacSha512Hex(options.secret ?? SIGNING_SECRET, message);
  return `t=${t},v1=${options.keyId ?? "whk_3f9a1c2e"}:${hex}`;
}

const BODY = bytes(
  JSON.stringify({ event: "charge.success", data: { reference: "ref-1" } }),
);

const check = (
  overrides: Partial<Parameters<typeof verifyPaystackSignature>[0]>,
) =>
  verifyPaystackSignature({
    rawBody: BODY,
    signedHeader: null,
    legacyHeader: null,
    signingSecret: SIGNING_SECRET,
    secretKey: SECRET_KEY,
    nowMs: NOW_MS,
    ...overrides,
  });

const HEX = "a".repeat(128);

describe("reading the Paystack-Signature header", () => {
  it("reads the time and the signature", () => {
    expect(parseSignatureHeader(`t=1760270400,v1=whk_1:${HEX}`)).toEqual({
      timestamp: 1760270400,
      signatures: [HEX],
    });
  });

  it("reads both signatures while a secret is being changed", () => {
    const other = "b".repeat(128);
    expect(
      parseSignatureHeader(`t=5,v1=whk_old:${HEX},v1=whk_new:${other}`)
        ?.signatures,
    ).toEqual([HEX, other]);
  });

  it("ignores fields it doesn't know and spaces around them", () => {
    expect(
      parseSignatureHeader(`t=5, v2=whatever , v1=whk_1:${HEX}, extra`),
    ).toEqual({ timestamp: 5, signatures: [HEX] });
  });

  it.each([
    ["no time", `v1=whk_1:${HEX}`],
    ["a time that isn't a number", `t=soon,v1=whk_1:${HEX}`],
    ["a negative time", `t=-5,v1=whk_1:${HEX}`],
    ["two times", `t=5,t=6,v1=whk_1:${HEX}`],
    ["no signature", "t=5"],
    ["a signature with no key id", `t=5,v1=${HEX}`],
    ["a signature that is too short", "t=5,v1=whk_1:abcd"],
    ["a signature that isn't hex", `t=5,v1=whk_1:${"z".repeat(128)}`],
    ["an upper-case signature", `t=5,v1=whk_1:${"A".repeat(128)}`],
    ["nothing", ""],
  ])("refuses %s", (_name, header) => {
    expect(parseSignatureHeader(header)).toBeNull();
  });
});

describe("the newer signature (a signing secret is set)", () => {
  it("accepts a correct one", async () => {
    const result = await check({ signedHeader: await signedHeader(BODY) });
    expect(result).toEqual({ valid: true, scheme: "signed" });
  });

  it("checks the exact bytes, including characters outside ASCII", async () => {
    const body = bytes(
      '{"event":"charge.success","data":{"name":"Wanjiru — Kamau é"}}',
    );
    const result = await check({
      rawBody: body,
      signedHeader: await signedHeader(body),
    });
    expect(result.valid).toBe(true);
  });

  it("refuses a body that was changed after it was signed", async () => {
    const header = await signedHeader(BODY);
    const result = await check({
      rawBody: bytes('{"event":"charge.success","data":{"reference":"ref-2"}}'),
      signedHeader: header,
    });
    expect(result).toMatchObject({ valid: false, reason: "mismatch" });
  });

  it("refuses the wrong secret", async () => {
    const result = await check({
      signedHeader: await signedHeader(BODY, { secret: "whsec_someone_else" }),
    });
    expect(result).toMatchObject({ valid: false, reason: "mismatch" });
  });

  it("refuses a time that was changed, since the time is signed too", async () => {
    const header = await signedHeader(BODY, { t: NOW_S - 10 });
    const forged = header.replace(`t=${NOW_S - 10}`, `t=${NOW_S}`);
    const result = await check({ signedHeader: forged });
    expect(result).toMatchObject({ valid: false, reason: "mismatch" });
  });

  it("accepts a signature up to five minutes old, and five minutes ahead", async () => {
    for (const offset of [
      -PAYSTACK_SIGNATURE_TOLERANCE_SECONDS,
      PAYSTACK_SIGNATURE_TOLERANCE_SECONDS,
    ]) {
      const result = await check({
        signedHeader: await signedHeader(BODY, { t: NOW_S + offset }),
      });
      expect(result.valid).toBe(true);
    }
  });

  it("refuses anything older or further ahead than that", async () => {
    for (const offset of [-301, 301]) {
      const result = await check({
        signedHeader: await signedHeader(BODY, { t: NOW_S + offset }),
      });
      expect(result).toMatchObject({ valid: false, reason: "stale" });
    }
  });

  it("accepts it when either of two signatures is right", async () => {
    const good = await signedHeader(BODY);
    const wrong = `${good},v1=whk_old:${"c".repeat(128)}`;
    expect((await check({ signedHeader: wrong })).valid).toBe(true);
    const wrongFirst = `t=${NOW_S},v1=whk_old:${"c".repeat(128)},${good.split(",")[1]}`;
    expect((await check({ signedHeader: wrongFirst })).valid).toBe(true);
  });

  it("refuses a header it can't read", async () => {
    const result = await check({ signedHeader: "garbage" });
    expect(result).toMatchObject({ valid: false, reason: "malformed" });
  });

  it("doesn't fall back to the older header when this one is missing", async () => {
    const legacy = await hmacSha512Hex(SECRET_KEY, BODY);
    const result = await check({ signedHeader: null, legacyHeader: legacy });
    expect(result).toMatchObject({ valid: false, reason: "missing" });
  });

  it("doesn't fall back to the older header when this one is wrong", async () => {
    const legacy = await hmacSha512Hex(SECRET_KEY, BODY);
    const result = await check({
      signedHeader: await signedHeader(BODY, { secret: "whsec_other" }),
      legacyHeader: legacy,
    });
    expect(result.valid).toBe(false);
  });
});

describe("the older signature (no signing secret is set)", () => {
  it("matches the published HMAC-SHA512 test vector (RFC 4231, case 2)", async () => {
    const result = await verifyPaystackSignature({
      rawBody: bytes("what do ya want for nothing?"),
      signedHeader: null,
      legacyHeader:
        "164b7a7bfcf819e2e395fbe73b56e0a387bd64222e831fd610270cd7ea2505549758bf75c05a994a6d034f65f8f0e6fdcaeab1a34d4a6b4b636e070a38bce737",
      signingSecret: null,
      secretKey: "Jefe",
      nowMs: NOW_MS,
    });
    expect(result).toEqual({ valid: true, scheme: "legacy" });
  });

  it("accepts a correct one", async () => {
    const result = await check({
      signingSecret: null,
      legacyHeader: await hmacSha512Hex(SECRET_KEY, BODY),
    });
    expect(result).toEqual({ valid: true, scheme: "legacy" });
  });

  it("accepts it in capital letters and with spaces around", async () => {
    const hex = await hmacSha512Hex(SECRET_KEY, BODY);
    const result = await check({
      signingSecret: null,
      legacyHeader: ` ${hex.toUpperCase()} `,
    });
    expect(result.valid).toBe(true);
  });

  it("refuses a changed body, the wrong key, and a short one", async () => {
    const hex = await hmacSha512Hex(SECRET_KEY, BODY);
    for (const attempt of [
      { rawBody: bytes("{}"), legacyHeader: hex },
      { legacyHeader: await hmacSha512Hex("sk_test_other", BODY) },
      { legacyHeader: hex.slice(0, 100) },
      { legacyHeader: "" },
    ]) {
      const result = await check({ signingSecret: null, ...attempt });
      expect(result.valid).toBe(false);
    }
  });

  it("says so when there is no signature at all", async () => {
    const result = await check({ signingSecret: null });
    expect(result).toMatchObject({ valid: false, reason: "missing" });
  });

  it("says it isn't set up when Paystack only sent the newer header", async () => {
    const result = await check({
      signingSecret: null,
      signedHeader: await signedHeader(BODY),
    });
    expect(result).toMatchObject({ valid: false, reason: "not_configured" });
  });
});

describe("with nothing to check against", () => {
  it("is not configured, whatever arrives", async () => {
    const result = await check({
      signingSecret: null,
      secretKey: null,
      signedHeader: await signedHeader(BODY),
      legacyHeader: await hmacSha512Hex(SECRET_KEY, BODY),
    });
    expect(result).toMatchObject({ valid: false, reason: "not_configured" });
  });
});

describe("reading a notification", () => {
  it("reads the event and its data", () => {
    expect(
      parsePaystackEvent('{"event":"charge.success","data":{"reference":"r"}}'),
    ).toEqual({ event: "charge.success", data: { reference: "r" } });
  });

  it.each([
    ["not JSON", "<html>"],
    ["an empty body", ""],
    ["a number", "5"],
    ["null", "null"],
    ["an array", "[]"],
    ["no event", '{"data":{}}'],
    ["an empty event", '{"event":"","data":{}}'],
    ["an event that isn't text", '{"event":5,"data":{}}'],
    ["no data", '{"event":"charge.success"}'],
    ["data that isn't an object", '{"event":"charge.success","data":"x"}'],
    ["data that is a list", '{"event":"charge.success","data":[]}'],
  ])("refuses %s", (_name, body) => {
    expect(parsePaystackEvent(body)).toBeNull();
  });
});
