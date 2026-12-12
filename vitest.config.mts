import { defineConfig } from "vitest/config";

// One `npm test` runs every package's tests. What each needs (the Convex
// test runtime, the "@/" alias) is set in that package's own vitest.config.mts.
export default defineConfig({
  test: {
    projects: ["apps/web", "packages/backend", "packages/shared"],
  },
});
