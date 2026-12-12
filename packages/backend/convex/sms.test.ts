import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { confirmationCodeMessage, readSmsConfig, sendSms } from "./lib/sms";

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const config = { username: "gouplift", apiKey: "at_key" };
const input = { to: "+254712345678", message: "Your GoUplift code is 123456." };

const answer = (statusCode: number, status: string, http = 201) =>
  new Response(
    JSON.stringify({
      SMSMessageData: {
        Message: "Sent to 1/1 Total Cost: KES 0.8000",
        Recipients: [
          {
            number: "+254712345678",
            statusCode,
            status,
            cost: "KES 0.8000",
            messageId: "ATXid_1",
          },
        ],
      },
    }),
    { status: http },
  );

describe("the settings", () => {
  it("needs both a username and a key", () => {
    expect(readSmsConfig({})).toBeNull();
    expect(readSmsConfig({ AFRICASTALKING_USERNAME: "gouplift" })).toBeNull();
    expect(readSmsConfig({ AFRICASTALKING_API_KEY: "k" })).toBeNull();
    expect(
      readSmsConfig({
        AFRICASTALKING_USERNAME: "  gouplift ",
        AFRICASTALKING_API_KEY: " k ",
      }),
    ).toEqual({ username: "gouplift", apiKey: "k" });
  });

  it("takes a sender name when there is one, and ignores a blank one", () => {
    const env = {
      AFRICASTALKING_USERNAME: "gouplift",
      AFRICASTALKING_API_KEY: "k",
    };
    expect(
      readSmsConfig({ ...env, AFRICASTALKING_SENDER_ID: "GOUPLIFT" }),
    ).toEqual({ username: "gouplift", apiKey: "k", senderId: "GOUPLIFT" });
    expect(readSmsConfig({ ...env, AFRICASTALKING_SENDER_ID: "  " })).toEqual({
      username: "gouplift",
      apiKey: "k",
    });
  });
});

describe("sendSms", () => {
  it("posts the number and message to Africa's Talking with the key in the header", async () => {
    fetchMock.mockResolvedValue(answer(101, "Success"));

    const outcome = await sendSms(input, config);

    expect(outcome).toEqual({ kind: "sent", messageId: "ATXid_1" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api.africastalking.com/version1/messaging");
    expect(init.method).toBe("POST");
    expect(init.headers.apiKey).toBe("at_key");
    expect(init.headers["Content-Type"]).toBe(
      "application/x-www-form-urlencoded",
    );
    const body = new URLSearchParams(init.body as URLSearchParams);
    expect(body.get("username")).toBe("gouplift");
    expect(body.get("to")).toBe("+254712345678");
    expect(body.get("message")).toBe(input.message);
    expect(body.get("from")).toBeNull();
  });

  it("sends from the sender name when one is set", async () => {
    fetchMock.mockResolvedValue(answer(100, "Processed"));
    await sendSms(input, { ...config, senderId: "GOUPLIFT" });
    const body = new URLSearchParams(fetchMock.mock.calls[0][1].body);
    expect(body.get("from")).toBe("GOUPLIFT");
  });

  it("uses the simulator for the sandbox username", async () => {
    fetchMock.mockResolvedValue(answer(102, "Queued"));
    await sendSms(input, { username: "sandbox", apiKey: "k" });
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://api.sandbox.africastalking.com/version1/messaging",
    );
  });

  it("counts processed, sent and queued as on their way", async () => {
    for (const [code, status] of [
      [100, "Processed"],
      [101, "Success"],
      [102, "Queued"],
    ] as const) {
      fetchMock.mockResolvedValueOnce(answer(code, status));
      expect((await sendSms(input, config)).kind).toBe("sent");
    }
  });

  it("reports a number the provider refuses, without trying again being worthwhile", async () => {
    fetchMock.mockResolvedValue(answer(403, "InvalidPhoneNumber"));
    expect(await sendSms(input, config)).toEqual({
      kind: "failed",
      retryable: false,
      error: "Africa's Talking refused the message: InvalidPhoneNumber (403).",
    });
  });

  it("says why when the number has switched off messages from businesses", async () => {
    fetchMock.mockResolvedValue(answer(406, "UserInBlacklist"));
    const outcome = await sendSms(input, config);
    expect(outcome).toMatchObject({
      kind: "failed",
      retryable: false,
      reason: "opted_out",
    });
    if (outcome.kind !== "failed") throw new Error("expected a failure");
    expect(outcome.error).toContain("UserInBlacklist (406)");
    expect(outcome.error).toMatch(/sender ID/);
  });

  it("names the sender ID and the balance as causes we can fix", async () => {
    fetchMock.mockResolvedValueOnce(answer(402, "InvalidSenderId"));
    const sender = await sendSms(input, config);
    expect(sender).toMatchObject({
      reason: "sender_not_accepted",
      retryable: false,
    });
    if (sender.kind !== "failed") throw new Error("expected a failure");
    expect(sender.error).toContain("AFRICASTALKING_SENDER_ID");

    fetchMock.mockResolvedValueOnce(answer(405, "InsufficientBalance"));
    const balance = await sendSms(input, config);
    expect(balance).toMatchObject({
      reason: "out_of_credit",
      retryable: false,
    });
    if (balance.kind !== "failed") throw new Error("expected a failure");
    expect(balance.error).toMatch(/balance/i);
  });

  it("gives no reason for a refusal it doesn't recognise", async () => {
    fetchMock.mockResolvedValue(answer(403, "InvalidPhoneNumber"));
    expect("reason" in (await sendSms(input, config))).toBe(false);
  });

  it("treats a gateway problem as worth trying again", async () => {
    for (const code of [500, 501, 502]) {
      fetchMock.mockResolvedValueOnce(answer(code, "GatewayError"));
      expect(await sendSms(input, config)).toMatchObject({
        kind: "failed",
        retryable: true,
      });
    }
  });

  it("reports a wrong key as a failure that trying again won't fix", async () => {
    fetchMock.mockResolvedValue(
      new Response("The supplied authentication is invalid", { status: 401 }),
    );
    expect(await sendSms(input, config)).toMatchObject({
      kind: "failed",
      retryable: false,
    });
  });

  it("treats the provider being down as worth trying again", async () => {
    fetchMock.mockResolvedValue(new Response("bad gateway", { status: 502 }));
    expect(await sendSms(input, config)).toMatchObject({
      kind: "failed",
      retryable: true,
    });
  });

  it("reports an answer it can't read instead of calling it sent", async () => {
    fetchMock.mockResolvedValue(
      new Response("<html>oops</html>", { status: 200 }),
    );
    expect(await sendSms(input, config)).toMatchObject({
      kind: "failed",
      retryable: false,
    });
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ SMSMessageData: { Recipients: [] } }), {
        status: 201,
      }),
    );
    expect((await sendSms(input, config)).kind).toBe("failed");
  });

  it("reports the network failing, worth trying again", async () => {
    fetchMock.mockRejectedValue(new Error("connection reset"));
    expect(await sendSms(input, config)).toMatchObject({
      kind: "failed",
      retryable: true,
    });
  });

  it("says texting isn't set up when there are no settings", async () => {
    const outcome = await sendSms(input, null);
    expect(outcome).toMatchObject({ kind: "failed", retryable: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps the number and the message out of what it reports", async () => {
    fetchMock.mockResolvedValue(
      new Response(
        `Rejected +254712345678 for "${input.message}" (code 123456)`,
        { status: 400 },
      ),
    );
    const outcome = await sendSms(input, config);
    expect(outcome.kind).toBe("failed");
    if (outcome.kind === "failed") {
      expect(outcome.error).not.toContain("+254712345678");
      expect(outcome.error).not.toContain(input.message);
    }
  });
});

describe("the message", () => {
  it("has the code, how long it lasts, and a warning not to share it", () => {
    const message = confirmationCodeMessage("123456", 5);
    expect(message).toContain("123456");
    expect(message).toContain("5 minutes");
    expect(message).toMatch(/never share/i);
    // One text, not two.
    expect(message.length).toBeLessThanOrEqual(160);
  });
});
