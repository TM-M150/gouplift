# GoUplift mobile app

Nothing is built here yet. This folder is wired into the workspace so the mobile app can start without restructuring the repo:

- `@gouplift/backend` gives it the typed Convex API (`import { api } from "@gouplift/backend/api"`, and `Id` / `Doc` types from `@gouplift/backend/dataModel`).
- `@gouplift/shared` gives it the rules, validation and constants the website and backend already use (`import { ... } from "@gouplift/shared/phone"`). Keep new code both sides need there; ESLint stops it importing React, Next or the browser.

## When mobile starts

1. Create the Expo app in this folder (`npx create-expo-app@latest .`) and keep `@gouplift/mobile` as the package name.
2. Check that React Native's React version fits next to the website's. If they differ, npm keeps a copy for each app.
3. Sign-in uses Better Auth against the same Convex backend as the website; the Expo client setup is separate from `apps/web/lib/auth-client.ts`.
4. Add `apps/mobile` to the lint and test setup the way `apps/web` is (a `vitest.config.mts`, and an entry in the root `vitest.config.mts`).
