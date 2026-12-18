# GoUplift

A for-profit crowdfunding platform for Kenya. Next.js 16 (App Router), Convex,
better-auth, zod 4, and shadcn components built on Base UI.

## Where things are

- `apps/web`: the website. `@/` means `apps/web/`.
- `apps/mobile`: a placeholder. There is no mobile app yet.
- `packages/backend`: the Convex backend. Its tests (`convex/*.test.ts`) use
  `convex-test`, with `./auth` mocked.
- `packages/shared`: rules, zod schemas and constants used by both the website
  and the backend, imported as `@gouplift/shared/<file>`. It is plain
  TypeScript: it may import only its own files, `zod` and `convex/values`
  (ESLint enforces this, see `packages/shared/eslint-rules.mjs`).

## Rules

- **Base UI, not Radix: never use `asChild`.** It does nothing here. Use the
  `render` prop instead, for example `<Button render={<Link href="/x" />}>`.
- **Next.js and Convex here are newer than what you know.** Before writing
  Next.js code, read the relevant guide in `node_modules/next/dist/docs/`.
  Before writing Convex code, read `node_modules/convex/docs/what-to-use-when.md`
  and then the guide it points to. They match the installed versions.
- Comments are short and say why, not what.
- Never commit `.env*` files.

## Before you open a pull request

Node 26 (`.nvmrc`). CI runs the first three; run all four.

```
npm run typecheck
npx eslint --max-warnings 0
npm test
npm run format:check
```

## Files that tools write

`apps/web/AGENTS.md` is written by `next dev` and `packages/backend/AGENTS.md`
by `convex dev`. They hold each tool's own notes, and each tool puts them back
if they are removed. Don't edit them by hand; if one changes, commit the change.
Each has a `CLAUDE.md` next to it that points to it.

`npx convex ai-files update` is run at the repository root on purpose. Here it
writes the Convex block below, `skills-lock.json`, `.agents/`, `.claude/` and
`convex/_generated/ai/ai-files.state.json`, which records the installed skills'
version. Run inside `packages/backend` it puts the skills and lock file there
instead. The root `convex/` folder is not stray: don't delete it, and don't move
the block, because the next update writes them back.

<!-- BEGIN:convex-agent-rules -->

## This is NOT the Convex you know

<!-- prettier-ignore -->
This version of Convex may differ from your training data: APIs, conventions and
recommended components may all have changed. Before writing any Convex code,
read `node_modules/convex/docs/what-to-use-when.md` first, then the relevant
guide in `node_modules/convex/docs/`. They match the installed version.

<!-- prettier-ignore -->
If your user has no Convex account, `npx convex dev` runs a backend on this
machine only. To put the app online without an account, follow
`node_modules/convex/docs/auth.md`.

`npx convex dev` adds this block back if it's removed, so commit it with your
work.

<!-- To turn this off, run npx convex ai-files disable. -->
<!-- END:convex-agent-rules -->
