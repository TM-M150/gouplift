import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PAYSTACK_API_URL,
  PaystackError,
  PaystackNotConfiguredError,
  fromPaystackAmount,
  getPaystackConfig,
  paystackKeyMode,
  paystackRequest,
  toPaystackAmount,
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
