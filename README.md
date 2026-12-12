# GoUplift

A crowdfunding platform for Kenya. People start fundraisers, tell their story and collect donations in Kenyan shillings (SasaPay) or US dollars (PayPal). Organizations can run fundraisers under their own page, and staff review fundraisers, organizations, identity checks and withdrawals in the admin area.

## Stack

- **Next.js 16** (App Router, React 19, TypeScript, Tailwind 4)
- **Convex** for the database and every server function
- **Better Auth** for sign-in: email and password, Google, and phone number with a code sent by text message (Africa's Talking)
- **shadcn/ui on Base UI**, **zod** for validation, **Sentry** for errors, **Resend** for email, **Cloudflare Turnstile** against bots
- Hosted on **Vercel** (the website) and **Convex** (the backend)

## Getting started

You need Node 24 (see `.nvmrc`).

```bash
npm ci
npx convex dev     # keeps the backend in sync; log in when asked
npm run dev        # in a second terminal
```

Open [http://localhost:3000](http://localhost:3000).

## Environment variables

They live in two places.

**The website** (`.env.local` locally, Project Settings on Vercel):

| Name                             | What it is                                                           |
| -------------------------------- | -------------------------------------------------------------------- |
| `NEXT_PUBLIC_CONVEX_URL`         | The deployment's `.convex.cloud` address                             |
| `NEXT_PUBLIC_CONVEX_SITE_URL`    | The deployment's `.convex.site` address (sign-in and the public API) |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Turnstile site key                                                   |
| `NEXT_PUBLIC_SENTRY_DSN`         | Sentry address for browser and server errors                         |

**The backend** (set with `npx convex env set NAME value`, and add `--prod` for the live deployment):

| Area              | Names                                                                                                                                                                                                                                                                                                           |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign-in and email | `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `TURNSTILE_SECRET_KEY`                                                                                                                                                                                                      |
| Text messages     | `AFRICASTALKING_USERNAME`, `AFRICASTALKING_API_KEY`, `AFRICASTALKING_SENDER_ID` (optional)                                                                                                                                                                                                                      |
| SasaPay           | `SASAPAY_BASE_URL`, `SASAPAY_CLIENT_ID`, `SASAPAY_CLIENT_SECRET`, `SASAPAY_MERCHANT_CODE`, `SASAPAY_CALLBACK_URL`, `SASAPAY_CALLBACK_SECRET`                                                                                                                                                                    |
| PayPal            | `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID`                                                                                                                                                                                                                                                 |
| Site and staff    | `SITE_URL` (optional, defaults to the address in `shared/site.ts`), `ALLOWED_APP_ORIGINS` (the site addresses payments may send people back to, comma separated), `STAFF_EMAIL_DOMAINS` (optional, limits staff roles to those email domains), `ALERT_EMAIL_TO` (who gets system alert emails, comma separated) |

## Scripts

| Command                       | What it does                |
| ----------------------------- | --------------------------- |
| `npm run dev`                 | Starts the website locally  |
| `npm run build` / `npm start` | Production build and server |
| `npm run lint`                | ESLint                      |
| `npm run format`              | Formats the code (Prettier) |
| `npm test`                    | Runs the tests              |

Before opening a pull request, run `npm run format`, `npx tsc --noEmit`, `npx eslint --max-warnings 0` and `npm test`. CI runs the last three. It has no build step on purpose: `next build` calls Convex to prerender pages, and Vercel's preview build on each pull request is the build check.

## Tests

Vitest with `convex-test`, in `convex/*.test.ts`, `lib/*.test.ts` and `shared/**/*.test.ts`, next to the code they cover. They need no Convex deployment and no network. Vitest 5 needs Node 22.12 or newer. The Convex deploy skips the test files because of the extra dot in their names.

## Where things are

| Folder            | What is in it                                                                                                                                                                                                                                                                      |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/`            | Pages. `(auth)` is sign-in, sign-up and the password and phone pages, `(site)` is the public site and signed-in pages, `admin/` is the staff area, `organizations/` holds organization pages and their dashboard, `embed/` is the widget that organizations put on their own sites |
| `components/ui/`  | shadcn components                                                                                                                                                                                                                                                                  |
| `components/web/` | Our own components, one folder per area (fundraiser, admin, payouts, ...)                                                                                                                                                                                                          |
| `convex/`         | The backend: `schema.ts`, one file per area, its own helpers in `convex/lib/`                                                                                                                                                                                                      |
| `shared/`         | Plain code the website, the backend and a future mobile app all use: rules, validation, constants and helper functions. It may only import other `shared/` files, `zod` and `convex/values`, and ESLint enforces that                                                              |
| `lib/`            | Website-only helpers that need React, Next or the browser, such as the auth client, SEO, Sentry and image resizing. `utils.ts` holds `cn()`, which shadcn expects there                                                                                                            |
| `content/`        | The Terms and Privacy Policy, as markdown                                                                                                                                                                                                                                          |
| `public/embed.js` | The script organizations paste into their site to show their fundraisers                                                                                                                                                                                                           |
| `assets/fonts/`   | Fonts used to draw the share pictures                                                                                                                                                                                                                                              |

## Conventions

- **Shared code stays plain.** Anything the backend, the website and a future mobile app all need goes in `shared/`. ESLint stops those files importing React, Next, `@/lib`, `components/` or `convex/_generated`, or using `window` and `document`. They may import other `shared/` files, `zod` and `convex/values`; to allow another package, add it to `SHARED_PACKAGES` in `eslint.config.mjs`. Code that needs React, Next or the browser lives in `lib/` or `components/`, and Convex never imports it.
- **Base UI, not Radix.** `asChild` does nothing here. Use the `render` prop instead.
- **Profile data comes from Convex, not the session.** The Better Auth session can be out of date after a save, so read name, image and similar fields from the `users` table.
- **Convex code:** read `convex/_generated/ai/guidelines.md` before changing it. It overrides what you may remember about Convex.
- **Next.js 16** differs from older versions. The guides for this exact version are in `node_modules/next/dist/docs/`.
- **Comments say why**, in plain words, where the reason isn't obvious from the code.

`AGENTS.md` and `CLAUDE.md` give the same rules to AI coding assistants. The Convex skills in `.claude/` and `.agents/` are for those assistants too; the website does not use them.

## Deploying

1. Set the backend variables on the live deployment with `--prod`.
2. `npx convex deploy` for the backend.
3. Merge to `main`; Vercel builds and deploys the website.
