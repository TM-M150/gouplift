import { captcha } from "better-auth/plugins/captcha";

// Refuses a sign-up that doesn't carry a Turnstile token Cloudflare accepts.
// Without this the box on the sign-up page only looked like protection: the
// token was never checked, so anyone could post straight to the sign-up address.
//
// Only sign-up. The plugin's default list also covers sign-in and password
// reset, which have no Turnstile box, and Google sign-in never passes through
// here. Phone sign-in can't make accounts (see phoneVerification.ts), so this
// is the only other way in.
//
// With no secret set the plugin refuses every sign-up rather than letting them
// through, so a missing TURNSTILE_SECRET_KEY shows up at once instead of
// quietly leaving the door open.
export function signUpCaptcha(secretKey = process.env.TURNSTILE_SECRET_KEY) {
  return captcha({
    provider: "cloudflare-turnstile",
    secretKey: secretKey ?? "",
    endpoints: ["/sign-up/email"],
  });
}
