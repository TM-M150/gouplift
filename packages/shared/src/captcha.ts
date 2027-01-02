// The sign-up page sends its Cloudflare Turnstile token in this header, and the
// server reads it from there. better-auth's captcha plugin owns the name; a
// backend test signs up with this constant, so a rename there fails loudly
// instead of turning every sign-up away.
export const CAPTCHA_RESPONSE_HEADER = "x-captcha-response";
