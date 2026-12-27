# GoUplift

A crowdfunding platform for Kenya. People start fundraisers, tell their story and collect donations in Kenyan shillings (SasaPay) or US dollars (PayPal). Organizations can run fundraisers under their own page, and staff review fundraisers, organizations, identity checks and withdrawals in the admin area.

## Stack

- **Next.js 16** (App Router, React 19, TypeScript, Tailwind 4)
- **Convex** for the database and every server function
- **Better Auth** for sign-in: email and password, Google, and phone number with a code sent by text message (Africa's Talking)
- **shadcn/ui on Base UI**, **zod** for validation, **Sentry** for errors, **Resend** for email, **Cloudflare Turnstile** against bots
- Hosted on **Vercel** (the website) and **Convex** (the backend)

## Getting started

You need Node 26 (see `.nvmrc`). Vercel runs the website on the same version, set by `engines` in `apps/web/package.json`.

```bash
npm ci                # installs every package in the repo
npm run dev:backend   # runs `convex dev` in packages/backend; log in when asked
npm run dev           # the website, in a second terminal
```

Open [http://localhost:3000](http://localhost:3000).

## Environment variables

They live in two places, matching the two folders that use them.

**The website** (`apps/web/.env.local` locally, Project Settings on Vercel):

| Name                             | What it is                                                                                                                                                                                                   |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `NEXT_PUBLIC_CONVEX_URL`         | The deployment's `.convex.cloud` address                                                                                                                                                                     |
| `NEXT_PUBLIC_CONVEX_SITE_URL`    | The deployment's `.convex.site` address (sign-in and the public API)                                                                                                                                         |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Turnstile site key                                                                                                                                                                                           |
| `NEXT_PUBLIC_SENTRY_DSN`         | Sentry address for browser and server errors                                                                                                                                                                 |
| `NEXT_PUBLIC_PAYSTACK_ENABLED`   | `true` offers Paystack to donors on the live site (hidden there until set); `false` hides it anywhere. Previews and local development show it by default. Built into the page, so redeploy after changing it |

**The backend** (set with `npx convex env set NAME value` run inside `packages/backend/`, and add `--prod` for the live deployment; `convex dev` keeps its own `.env.local` there):

| Area              | Names                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign-in and email | `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `TURNSTILE_SECRET_KEY`                                                                                                                                                                                                                                                                                                                                                                 |
| Text messages     | `AFRICASTALKING_USERNAME`, `AFRICASTALKING_API_KEY`, `AFRICASTALKING_SENDER_ID` (optional)                                                                                                                                                                                                                                                                                                                                                                                 |
| SasaPay           | `SASAPAY_BASE_URL`, `SASAPAY_CLIENT_ID`, `SASAPAY_CLIENT_SECRET`, `SASAPAY_MERCHANT_CODE`, `SASAPAY_CALLBACK_URL`, `SASAPAY_CALLBACK_SECRET`                                                                                                                                                                                                                                                                                                                               |
| PayPal            | `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID`                                                                                                                                                                                                                                                                                                                                                                                                            |
| Paystack          | `PAYSTACK_SECRET_KEY` (the `sk_test_` or `sk_live_` key; not the public `pk_` key), optionally `PAYSTACK_WEBHOOK_SIGNING_SECRET` (the `whsec_` secret under Developers, API configuration, if your dashboard shows one; without it the key signs the notifications). The webhook address is `<site address>/paystack/webhook`. The live site refuses an `sk_test_` key (a test payment succeeds without any money moving), so the live deployment needs the `sk_live_` key |
| Site and staff    | `SITE_URL` (optional, defaults to the address in `shared/site.ts`), `ALLOWED_APP_ORIGINS` (the site addresses payments may send people back to, comma separated), `STAFF_EMAIL_DOMAINS` (optional, limits staff roles to those email domains), `ALERT_EMAIL_TO` (who gets system alert emails, comma separated)                                                                                                                                                            |

## Scripts

Run these from the repository root.

| Command                                          | What it does                                    |
| ------------------------------------------------ | ----------------------------------------------- |
| `npm run dev`                                    | Starts the website locally                      |
| `npm run dev:backend`                            | Keeps the Convex backend in sync (`convex dev`) |
| `npm run build` / `npm start`                    | Production build and server of the website      |
| `npm run typecheck`                              | TypeScript, in every package                    |
| `npm run lint`                                   | ESLint, on every package                        |
| `npm run format`                                 | Formats the code (Prettier)                     |
| `npm test`                                       | Runs the tests of every package                 |
| `npm install convex@latest -w @gouplift/backend` | Updates Convex Backend                          |
| `npx convex ai-files update`                     | Updates Convex AI files and skills (see below)  |

Run `npx convex ai-files update` here at the root, not in `packages/backend`: it keeps the Convex skills in `.agents/` and `.claude/` and their lock file at the root (run in `packages/backend`, they would land there instead). It also adds a Convex section to `AGENTS.md` and a state file under `convex/_generated/ai/`; those are expected, commit them.

Before opening a pull request, run `npm run format`, `npm run typecheck`, `npx eslint --max-warnings 0` and `npm test`. CI runs the last three. It has no build step on purpose: `next build` calls Convex to prerender pages, and Vercel's preview build on each pull request is the build check.

## Tests

Vitest with `convex-test`, next to the code they cover: `packages/backend/convex/*.test.ts`, `apps/web/lib/*.test.ts` and `packages/shared/src/**/*.test.ts`. `npm test` runs all three (one Vitest project per package); `npm test -w @gouplift/shared` runs one. They need no Convex deployment and no network. Vitest 5 needs Node 22.12 or newer. The Convex deploy skips the test files because of the extra dot in their names.

## Where things are

The repository is an npm workspace: two apps and two packages. Packages import each other by name (`@gouplift/shared/phone`, `@gouplift/backend/api`), never by a relative path that leaves their own folder.

| Folder              | What is in it                                                                                                                                                                                                                                  |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/web/`         | The website (Next.js): pages, components and website-only helpers. Its own folders are listed below                                                                                                                                            |
| `apps/mobile/`      | The mobile app. Empty for now: the folder is already wired to the two packages (see its README)                                                                                                                                                |
| `packages/backend/` | The Convex backend, in `convex/`: `schema.ts`, one file per area, its own helpers in `convex/lib/`. The website reads its typed API as `@gouplift/backend/api`. Run `convex` commands from this folder, except `ai-files update` (see Scripts) |
| `packages/shared/`  | Plain code the website, the backend and the mobile app all use, in `src/`: rules, validation, constants and helper functions. It may only import other shared files, `zod` and `convex/values`, and ESLint enforces that (`eslint-rules.mjs`)  |

Inside `apps/web/` (the `@/` alias means this folder):

| Folder            | What is in it                                                                                                                                                                                                                                                                      |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/`            | Pages. `(auth)` is sign-in, sign-up and the password and phone pages, `(site)` is the public site and signed-in pages, `admin/` is the staff area, `organizations/` holds organization pages and their dashboard, `embed/` is the widget that organizations put on their own sites |
| `components/ui/`  | shadcn components                                                                                                                                                                                                                                                                  |
| `components/web/` | Our own components, one folder per area (fundraiser, admin, payouts, ...)                                                                                                                                                                                                          |
| `lib/`            | Website-only helpers that need React, Next or the browser, such as the auth client, SEO, Sentry and image resizing. `utils.ts` holds `cn()`, which shadcn expects there                                                                                                            |
| `content/`        | The Terms and Privacy Policy, as markdown                                                                                                                                                                                                                                          |
| `public/embed.js` | The script organizations paste into their site to show their fundraisers                                                                                                                                                                                                           |
| `assets/fonts/`   | Fonts used to draw the share pictures                                                                                                                                                                                                                                              |

## Conventions

- **Shared code stays plain.** Anything the backend, the website and the mobile app all need goes in `packages/shared/src`. ESLint stops those files importing React, Next, the website or the backend, or using `window` and `document`. They may import other shared files, `zod` and `convex/values`; to allow another package, add it to `SHARED_PACKAGES` in `packages/shared/eslint-rules.mjs`. Code that needs React, Next or the browser lives in `apps/web`, and the backend never imports it.
- **Base UI, not Radix.** `asChild` does nothing here. Use the `render` prop instead.
- **Profile data comes from Convex, not the session.** The Better Auth session can be out of date after a save, so read name, image and similar fields from the `users` table.
- **Convex code:** read `packages/backend/convex/_generated/ai/guidelines.md` before changing it. It overrides what you may remember about Convex.
- **Next.js 16** differs from older versions. The guides for this exact version are in `node_modules/next/dist/docs/`.
- **Comments say why**, in plain words, where the reason isn't obvious from the code.

`AGENTS.md` and `CLAUDE.md` give the same rules to AI coding assistants. The Convex skills in `.claude/` and `.agents/` are for those assistants too; the website does not use them.

## Deploying

1. Set the backend variables on the live deployment with `--prod` (from `packages/backend/`).
2. `npm run deploy -w @gouplift/backend` for the backend.
3. Merge to `main`; Vercel builds and deploys the website. The Vercel project's **Root Directory** must be `apps/web` (Settings, General), with "Include source files outside of the Root Directory" left on, because the website imports from `packages/`.
