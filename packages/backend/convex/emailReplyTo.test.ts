import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Pretend the support address has been filled in (it is left empty in
// shared/site.ts until the mailbox exists).
vi.mock("@gouplift/shared/site", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@gouplift/shared/site")>()),
  SUPPORT_EMAIL: "support@gouplift.africa",
}));

import { EMAIL_FROM, replyToField, sendEmail } from "./lib/email";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  fetchMock.mockReset();
  fetchMock.mockImplementation(
    async () => new Response(JSON.stringify({ id: "em_1" }), { status: 200 }),
  );
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Reply-To on the emails GoUplift sends", () => {
  it("points replies at the support address once there is one", () => {
    expect(replyToField()).toEqual({ reply_to: "support@gouplift.africa" });
  });

  it("sends it with the email, and still sends from the noreply address", async () => {
    await sendEmail({
      to: "donor@example.test",
      subject: "Hello",
      html: "<p>Hello</p>",
      text: "Hello",
      idempotencyKey: "receipt-abc-0",
    });

    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.from).toBe(EMAIL_FROM);
    expect(body.reply_to).toBe("support@gouplift.africa");
  });
});
