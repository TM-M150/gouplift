import { defineConfig } from "vitest/config";

// src/ tests run in the edge runtime, the closest thing here to where this
// code runs in Convex. The lint-rule test at the package root sets its own
// (Node) environment, because it runs ESLint.
export default defineConfig({
  test: {
    name: "shared",
    environment: "edge-runtime",
    include: ["src/**/*.test.ts", "*.test.ts"],
  },
});
