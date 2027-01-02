// @vitest-environment node
//
// Runs better-auth's real sign-up against an in-memory database, with
// Cloudflare's answer stood in for, to check what the server does with the
// Turnstile token: the box on the sign-up page is only protection if a sign-up
// without an accepted token makes no account.

import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { CAPTCHA_RESPONSE_HEADER } from "@gouplift/shared/captcha";
import { signUpCaptcha } from "./lib/signUpCaptcha";

const BASE = "http://localhost:3000";
const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const SECRET = "test-turnstile-secret";
const EMAIL = "wanjiru@example.test";
const PASSWORD = "a-good-password-123";

type Row = Record<string, unknown>;

function makeAuth(captcha = signUpCaptcha(SECRET)) {
  const db: Record<string, Row[]> = {
    user: [],
    session: [],
    account: [],
    verification: [],
  };
  const auth = betterAuth({
    baseURL: BASE,
    secret: "a-test-secret-that-is-long-enough-for-better-auth",
    database: memoryAdapter(db),
    trustedOrigins: [BASE],
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: false,
      sendResetPassword: async () => {},
    },
    plugins: [captcha],
  });
  return { auth, db };
}

type Auth = ReturnType<typeof makeAuth>["auth"];

/** A request to an auth address, with the token header when one is given. */
function post(path: string, body: unknown, token?: string) {
  return new Request(`${BASE}/api/auth${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: BASE,
      ...(token === undefined ? {} : { [CAPTCHA_RESPONSE_HEADER]: token }),
    },
    body: JSON.stringify(body),
  });
}

async function signUp(auth: Auth, token?: string, email = EMAIL) {
  const res = await auth.handler(
    post(
      "/sign-up/email",
      { name: "Wanjiru Kamau", email, password: PASSWORD },
      token,
    ),
  );
  return {
    status: res.status,
    body: (await res.json().catch(() => null)) as {
      user?: { id: string };
      code?: string;
      message?: string;
    } | null,
  };
}

/** What Cloudflare is asked, and what it answers. */
const siteverify =
  vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

function cloudflareSays(body: unknown, status = 200) {
  siteverify.mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    }),
  );
}

beforeEach(() => {
  siteverify.mockReset();
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
    siteverify(
      String(input instanceof Request ? input.url : input),
      init ?? {},
    ),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("signing up with a Turnstile token", () => {
  it("makes the account when Cloudflare accepts the token", async () => {
    cloudflareSays({ success: true });
    const { auth, db } = makeAuth();

    const made = await signUp(auth, "good-token");

    expect(made.status).toBe(200);
    expect(made.body?.user?.id).toBeTruthy();
    expect(db.user).toHaveLength(1);
  });

  it("sends Cloudflare the token and the secret", async () => {
    cloudflareSays({ success: true });
    const { auth } = makeAuth();

    await signUp(auth, "good-token");

    expect(siteverify).toHaveBeenCalledTimes(1);
    const [url, init] = siteverify.mock.calls[0];
    expect(url).toBe(SITEVERIFY);
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toMatchObject({
      secret: SECRET,
      response: "good-token",
    });
  });

  it("makes no account when there is no token, and does not ask Cloudflare", async () => {
    const { auth, db } = makeAuth();

    const made = await signUp(auth);

    expect(made.status).toBe(400);
    expect(made.body?.code).toBe("MISSING_RESPONSE");
    expect(db.user).toHaveLength(0);
    expect(db.session).toHaveLength(0);
    expect(siteverify).not.toHaveBeenCalled();
  });

  it("makes no account when the token is empty", async () => {
    const { auth, db } = makeAuth();

    const made = await signUp(auth, "");

    expect(made.status).toBe(400);
    expect(db.user).toHaveLength(0);
    expect(siteverify).not.toHaveBeenCalled();
  });

  it("makes no account when Cloudflare refuses the token", async () => {
    cloudflareSays({
      success: false,
      "error-codes": ["invalid-input-response"],
    });
    const { auth, db } = makeAuth();

    const made = await signUp(auth, "forged-token");

    expect(made.status).toBe(403);
    expect(made.body?.code).toBe("VERIFICATION_FAILED");
    expect(db.user).toHaveLength(0);
    expect(db.session).toHaveLength(0);
  });

  it("makes no account for a token used a second time", async () => {
    // Cloudflare accepts a token once and refuses it after that.
    siteverify
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            "error-codes": ["timeout-or-duplicate"],
          }),
          { status: 200 },
        ),
      );
    const { auth, db } = makeAuth();

    const first = await signUp(auth, "one-use-token", EMAIL);
    const replay = await signUp(auth, "one-use-token", "someone@example.test");

    expect(first.status).toBe(200);
    expect(replay.status).toBe(403);
    expect(db.user).toHaveLength(1);
  });

  it("makes no account when Cloudflare can't be reached", async () => {
    siteverify.mockRejectedValue(new Error("network down"));
    const { auth, db } = makeAuth();

    const made = await signUp(auth, "good-token");

    expect(made.status).toBeGreaterThanOrEqual(400);
    expect(db.user).toHaveLength(0);
  });

  it("makes no account when Cloudflare answers with an error", async () => {
    cloudflareSays({ success: true }, 500);
    const { auth, db } = makeAuth();

    const made = await signUp(auth, "good-token");

    expect(made.status).toBeGreaterThanOrEqual(400);
    expect(db.user).toHaveLength(0);
  });
});

describe("when the secret is missing", () => {
  it("makes no account, rather than letting everyone through", async () => {
    // Cloudflare would say yes to anything, so only the missing secret can stop it.
    cloudflareSays({ success: true });
    const { auth, db } = makeAuth(signUpCaptcha(""));

    const made = await signUp(auth, "good-token");

    expect(made.status).toBe(500);
    expect(db.user).toHaveLength(0);
    expect(siteverify).not.toHaveBeenCalled();
  });

  it("reads TURNSTILE_SECRET_KEY unless one is given", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", "secret-from-the-deployment");
    cloudflareSays({ success: true });
    // No secret given, so it falls back to the environment, as the real setup
    // does.
    const { auth, db } = makeAuth(signUpCaptcha());

    const made = await signUp(auth, "good-token");

    expect(made.status).toBe(200);
    expect(db.user).toHaveLength(1);
    const init = siteverify.mock.calls[0][1];
    expect(JSON.parse(String(init.body)).secret).toBe(
      "secret-from-the-deployment",
    );
  });

  it("refuses sign-ups when the environment has no secret either", async () => {
    vi.stubEnv("TURNSTILE_SECRET_KEY", undefined);
    cloudflareSays({ success: true });
    const { auth, db } = makeAuth(signUpCaptcha());

    const made = await signUp(auth, "good-token");

    expect(made.status).toBe(500);
    expect(db.user).toHaveLength(0);
    expect(siteverify).not.toHaveBeenCalled();
  });
});

describe("the other sign-in addresses", () => {
  // They have no Turnstile box, so asking for a token there would lock people
  // out of their own accounts.
  it("lets an existing account sign in with no token", async () => {
    cloudflareSays({ success: true });
    const { auth } = makeAuth();
    await signUp(auth, "good-token");
    siteverify.mockClear();

    const res = await auth.handler(
      post("/sign-in/email", { email: EMAIL, password: PASSWORD }),
    );

    expect(res.status).toBe(200);
    expect(siteverify).not.toHaveBeenCalled();
  });

  it("lets someone ask for a password reset with no token", async () => {
    cloudflareSays({ success: true });
    const { auth } = makeAuth();
    await signUp(auth, "good-token");
    siteverify.mockClear();

    const res = await auth.handler(
      post("/request-password-reset", { email: EMAIL, redirectTo: "/reset" }),
    );

    expect(res.status).toBe(200);
    expect(siteverify).not.toHaveBeenCalled();
  });
});

describe("the real sign-in setup", () => {
  const source = readFileSync(new URL("./auth.ts", import.meta.url), "utf8");

  it("checks the token on sign-up", () => {
    expect(source).toMatch(/plugins:\s*\[[^\]]*\bsignUpCaptcha\(\)/);
  });
});
