import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PAYSTACK_API_URL,
  PaystackError,
  PaystackNotConfiguredError,
  PAYSTACK_CHECKOUT_CHANNELS,
  fromPaystackAmount,
  getPaystackConfig,
  isLiveSiteOrigin,
  mapPaystackChannel,
  initializePaystackTransaction,
  parsePaystackCharge,
  parsePaystackCheckoutSession,
  paystackKeyMode,
  paystackRequest,
  toPaystackAmount,
  verifyPaystackTransaction,
} from "./lib/paystack";

const SECRET = "sk_test_abc123secret";
const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubEnv("PAYSTACK_SECRET_KEY", SECRET);
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const asIs = (data: unknown) => data;

// The error a request ended with. Fails the test if it didn't fail.
async function failureOf(promise: Promise<unknown>): Promise<PaystackError> {
  try {
    await promise;
  } catch (error) {
    return error as PaystackError;
  }
  throw new Error("Expected the request to fail.");
}

describe("amounts", () => {
  it("sends shillings as cents", () => {
    expect(toPaystackAmount(250)).toBe(25000);
    expect(toPaystackAmount(99.99)).toBe(9999);
    expect(toPaystackAmount(1)).toBe(100);
  });

  it("doesn't pick up floating-point drift", () => {
    // 0.1 + 0.2 and 1.005 are the classic ones that miss by a hair.
    expect(toPaystackAmount(0.1 + 0.2)).toBe(30);
    expect(toPaystackAmount(1.005)).toBe(100);
    expect(Number.isInteger(toPaystackAmount(19.99))).toBe(true);
  });

  it.each([0, -5, Number.NaN, Number.POSITIVE_INFINITY])(
    "refuses %s",
    (amount) => {
      expect(() => toPaystackAmount(amount)).toThrow();
    },
  );

  it("reads cents back as shillings", () => {
    expect(fromPaystackAmount(25000)).toBe(250);
    expect(fromPaystackAmount(9999)).toBe(99.99);
    expect(fromPaystackAmount(0)).toBe(0);
  });

  it("round-trips every amount a donor can type", () => {
    for (const kes of [1, 50, 99.99, 250, 1234.56, 150000]) {
      expect(fromPaystackAmount(toPaystackAmount(kes))).toBe(kes);
    }
  });

  it("refuses a nonsense amount from Paystack", () => {
    expect(() => fromPaystackAmount(-1)).toThrow();
    expect(() => fromPaystackAmount(Number.NaN)).toThrow();
  });
});

describe("the live site's address", () => {
  it("knows the live site, with or without www and in any case", () => {
    expect(isLiveSiteOrigin("https://www.gouplift.africa")).toBe(true);
    expect(isLiveSiteOrigin("https://gouplift.africa")).toBe(true);
    expect(isLiveSiteOrigin("https://WWW.GoUplift.Africa")).toBe(true);
    expect(isLiveSiteOrigin("https://www.gouplift.africa/fundraiser/x")).toBe(
      true,
    );
  });

  it("knows local development, previews and look-alikes are not it", () => {
    expect(isLiveSiteOrigin("http://localhost:3000")).toBe(false);
    expect(isLiveSiteOrigin("https://gouplift-git-x.vercel.app")).toBe(false);
    expect(isLiveSiteOrigin("https://gouplift.africa.evil.test")).toBe(false);
    expect(isLiveSiteOrigin("https://notgouplift.africa")).toBe(false);
    expect(isLiveSiteOrigin("https://shop.gouplift.africa")).toBe(false);
  });

  it("is false for an address that isn't one", () => {
    expect(isLiveSiteOrigin("")).toBe(false);
    expect(isLiveSiteOrigin("not a url")).toBe(false);
  });
});

describe("the key", () => {
  it("knows a test key from a live key", () => {
    expect(paystackKeyMode("sk_test_abc")).toBe("test");
    expect(paystackKeyMode("sk_live_abc")).toBe("live");
  });

  it("doesn't take a public key, an empty key or an unrelated string", () => {
    expect(paystackKeyMode("pk_test_abc")).toBeNull();
    expect(paystackKeyMode("pk_live_abc")).toBeNull();
    expect(paystackKeyMode("sk_test_")).toBeNull();
    expect(paystackKeyMode("sk_live_")).toBeNull();
    expect(paystackKeyMode("")).toBeNull();
    expect(paystackKeyMode("hello")).toBeNull();
  });

  it("reads it from the environment, trimmed", () => {
    vi.stubEnv("PAYSTACK_SECRET_KEY", `  ${SECRET}\n`);
    expect(getPaystackConfig()).toEqual({ secretKey: SECRET, mode: "test" });
  });

  it("is not configured when it is missing, blank or a public key", () => {
    vi.stubEnv("PAYSTACK_SECRET_KEY", "");
    expect(getPaystackConfig()).toBeNull();
    vi.stubEnv("PAYSTACK_SECRET_KEY", "   ");
    expect(getPaystackConfig()).toBeNull();
    vi.stubEnv("PAYSTACK_SECRET_KEY", "pk_test_publickey");
    expect(getPaystackConfig()).toBeNull();
  });
});

describe("a request", () => {
  it("sends the key, the body and the path, and returns the parsed data", async () => {
    fetchMock.mockResolvedValue(
      json({ status: true, message: "ok", data: { authorization_url: "u" } }),
    );

    const data = await paystackRequest(
      "/transaction/initialize",
      (d) => d as { authorization_url: string },
      { body: { amount: 25000 } },
    );

    expect(data).toEqual({ authorization_url: "u" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${PAYSTACK_API_URL}/transaction/initialize`);
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe(`Bearer ${SECRET}`);
    expect(init.headers["Content-Type"]).toBe("application/json");
    expect(JSON.parse(init.body)).toEqual({ amount: 25000 });
  });

  it("is a GET with no body when it has nothing to send", async () => {
    fetchMock.mockResolvedValue(json({ status: true, message: "", data: {} }));
    await paystackRequest("/transaction/verify/abc", asIs);
    const [, init] = fetchMock.mock.calls[0];
    expect(init.method).toBe("GET");
    expect(init.body).toBeUndefined();
    expect(init.headers["Content-Type"]).toBeUndefined();
  });

  it("doesn't call Paystack at all without a usable key", async () => {
    vi.stubEnv("PAYSTACK_SECRET_KEY", "pk_test_wrongkey");
    await expect(
      paystackRequest("/transaction/verify/x", asIs),
    ).rejects.toBeInstanceOf(PaystackNotConfiguredError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a path that doesn't start with a slash", async () => {
    await expect(paystackRequest("transaction/verify/x", asIs)).rejects.toThrow(
      "slash",
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("explains a refusal in Paystack's words and says not to retry it", async () => {
    fetchMock.mockResolvedValue(
      json({ status: false, message: "Invalid key" }, 401),
    );
    const error = await failureOf(paystackRequest("/x", asIs));
    expect(error).toBeInstanceOf(PaystackError);
    expect(error.message).toContain("Invalid key");
    expect(error.message).toContain("401");
    expect(error.httpStatus).toBe(401);
    expect(error.retryable).toBe(false);
  });

  it("treats a 200 that says it failed as a refusal, not a glitch", async () => {
    fetchMock.mockResolvedValue(
      json({ status: false, message: "Duplicate Transaction Reference" }),
    );
    const error = await failureOf(paystackRequest("/x", asIs));
    expect(error).toBeInstanceOf(PaystackError);
    expect(error.message).toContain("Duplicate Transaction Reference");
    expect(error.retryable).toBe(false);
  });

  it.each([408, 429, 500, 502, 503])(
    "says %i is worth retrying",
    async (status) => {
      fetchMock.mockResolvedValue(
        json({ status: false, message: "busy" }, status),
      );
      const error = await failureOf(paystackRequest("/x", asIs));
      expect(error.retryable).toBe(true);
      expect(error.httpStatus).toBe(status);
    },
  );

  it("says a network failure is worth retrying, and has no status", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    const error = await failureOf(paystackRequest("/x", asIs));
    expect(error).toBeInstanceOf(PaystackError);
    expect(error.httpStatus).toBeNull();
    expect(error.retryable).toBe(true);
  });

  it("copes with a web page where JSON should be", async () => {
    fetchMock.mockResolvedValue(
      new Response("<html>Bad gateway</html>", { status: 502 }),
    );
    const error = await failureOf(paystackRequest("/x", asIs));
    expect(error).toBeInstanceOf(PaystackError);
    expect(error.message).toContain("502");
    expect(error.message).toContain("no explanation");
    expect(error.message).not.toContain("html");
    expect(error.retryable).toBe(true);
  });

  it("is an error when the answer isn't in the shape the caller expects", async () => {
    fetchMock.mockResolvedValue(json({ status: true, message: "", data: {} }));
    const error = await failureOf(
      paystackRequest("/x", () => {
        throw new Error("no authorization_url");
      }),
    );
    expect(error).toBeInstanceOf(PaystackError);
    expect(error.message).toContain("expected shape");
    expect(error.message).not.toContain("authorization_url");
    expect(error.retryable).toBe(false);
  });

  it("never puts the key or the donor's details in an error", async () => {
    const donor = { email: "donor@example.test", phone: "+254712345678" };
    for (const failure of [
      () =>
        fetchMock.mockResolvedValue(
          json({ status: false, message: "no" }, 400),
        ),
      () => fetchMock.mockRejectedValue(new Error(`boom ${SECRET}`)),
      () => fetchMock.mockResolvedValue(new Response("nope", { status: 500 })),
    ]) {
      failure();
      const error = await failureOf(
        paystackRequest("/x", asIs, { body: donor }),
      );
      expect(error.message).not.toContain(SECRET);
      expect(error.message).not.toContain(donor.email);
      expect(error.message).not.toContain(donor.phone);
    }
  });
});

describe("reading what Paystack says about a payment", () => {
  const sample = {
    id: 4099260516,
    reference: "ref-1",
    status: "success",
    amount: 80000,
    currency: "KES",
    channel: "mobile_money",
    fees: 1200,
    paid_at: "2026-12-25T01:00:00.000Z",
    gateway_response: "Successful",
    authorization: { bank: "M-PESA", channel: "mobile_money" },
  };

  it("reads the fields we use", () => {
    expect(parsePaystackCharge(sample)).toEqual({
      id: "4099260516",
      reference: "ref-1",
      status: "success",
      amountSubunits: 80000,
      currency: "KES",
      channel: "mobile_money",
      feesSubunits: 1200,
      paidAt: "2026-12-25T01:00:00.000Z",
      gatewayResponse: "Successful",
      networkHint: "m-pesa",
    });
  });

  it("copes with what Paystack leaves out", () => {
    const charge = parsePaystackCharge({
      id: "abc",
      reference: "r",
      status: "abandoned",
      amount: 100,
      currency: "KES",
    });
    expect(charge).toMatchObject({
      id: "abc",
      channel: null,
      feesSubunits: null,
      paidAt: null,
      gatewayResponse: null,
      networkHint: "",
    });
  });

  it.each([
    ["not an object", "x"],
    ["null", null],
    ["no reference", { ...sample, reference: undefined }],
    ["no status", { ...sample, status: undefined }],
    ["no currency", { ...sample, currency: undefined }],
    ["no id", { ...sample, id: undefined }],
    ["an amount that isn't a number", { ...sample, amount: "800" }],
    ["an amount with a fraction", { ...sample, amount: 800.5 }],
    ["a negative amount", { ...sample, amount: -1 }],
  ])("refuses %s", (_name, data) => {
    expect(() => parsePaystackCharge(data)).toThrow();
  });

  it("asks Paystack by reference, with the reference made safe for a web address", async () => {
    fetchMock.mockResolvedValue(
      json({ status: true, message: "Verification successful", data: sample }),
    );
    const charge = await verifyPaystackTransaction("a b/c?d");
    expect(charge.id).toBe("4099260516");
    expect(fetchMock.mock.calls[0][0]).toBe(
      `${PAYSTACK_API_URL}/transaction/verify/a%20b%2Fc%3Fd`,
    );
  });

  it("is an error when Paystack's answer isn't a payment", async () => {
    fetchMock.mockResolvedValue(
      json({ status: true, message: "ok", data: {} }),
    );
    await expect(verifyPaystackTransaction("r")).rejects.toThrow(
      "expected shape",
    );
  });
});

describe("how the donor paid", () => {
  const method = (channel: string | null, networkHint = "") =>
    mapPaystackChannel({ channel, networkHint });

  it("knows cards, Apple Pay and bank transfers", () => {
    expect(method("card")).toBe("CARD");
    expect(method("apple_pay")).toBe("CARD");
    expect(method("bank_transfer")).toBe("BANK");
  });

  it("tells M-Pesa from Airtel Money by the network named", () => {
    expect(method("mobile_money", "m-pesa")).toBe("MPESA");
    expect(method("mobile_money", "mpesa")).toBe("MPESA");
    expect(method("mobile_money", "airtel money")).toBe("AIRTEL_MONEY");
  });

  it("leaves it blank rather than guess, because it goes on the receipt", () => {
    expect(method("mobile_money")).toBeUndefined();
    expect(method("mobile_money", "some other network")).toBeUndefined();
    expect(method("ussd")).toBeUndefined();
    expect(method(null)).toBeUndefined();
  });
});

describe("setting up a payment", () => {
  const session = {
    authorization_url: "https://checkout.paystack.com/abc123",
    access_code: "abc123",
    reference: "gu-1",
  };
  const request = {
    email: "donor@example.test",
    amountKes: 250,
    reference: "gu-1",
    returnUrl: "https://gouplift.example.test/fundraiser/f?donation=d",
    cancelUrl: "https://gouplift.example.test/fundraiser/f?donation=d",
    details: [{ label: "Donation", key: "donation_id", value: "d" }],
  };

  it("reads the page to send the donor to", () => {
    expect(parsePaystackCheckoutSession(session)).toEqual({
      authorizationUrl: "https://checkout.paystack.com/abc123",
      accessCode: "abc123",
      reference: "gu-1",
    });
  });

  it("refuses an answer that is missing something or isn't a secure address", () => {
    for (const bad of [
      null,
      "text",
      {},
      { ...session, authorization_url: "" },
      { ...session, access_code: undefined },
      { ...session, reference: 7 },
      { ...session, authorization_url: "http://checkout.example.test" },
      { ...session, authorization_url: "javascript:alert(1)" },
      { ...session, authorization_url: "not a web address" },
    ]) {
      expect(() => parsePaystackCheckoutSession(bad)).toThrow();
    }
  });

  it("offers M-Pesa and cards only", () => {
    expect([...PAYSTACK_CHECKOUT_CHANNELS]).toEqual(["mobile_money", "card"]);
  });

  it("sends the amount in cents and the details as custom fields", async () => {
    fetchMock.mockResolvedValue(
      json({
        status: true,
        message: "Authorization URL created",
        data: session,
      }),
    );

    await initializePaystackTransaction(request);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${PAYSTACK_API_URL}/transaction/initialize`);
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({
      email: "donor@example.test",
      amount: 25000,
      currency: "KES",
      reference: "gu-1",
      channels: ["mobile_money", "card"],
      callback_url: request.returnUrl,
      metadata: {
        cancel_action: request.cancelUrl,
        custom_fields: [
          {
            display_name: "Donation",
            variable_name: "donation_id",
            value: "d",
          },
        ],
      },
    });
  });

  it("refuses an answer about a different reference, and isn't a retryable error", async () => {
    fetchMock.mockResolvedValue(
      json({
        status: true,
        message: "ok",
        data: { ...session, reference: "someone-else" },
      }),
    );

    const failure = await initializePaystackTransaction(request).catch(
      (error) => error,
    );

    expect(failure).toBeInstanceOf(PaystackError);
    expect((failure as PaystackError).retryable).toBe(false);
  });
});
