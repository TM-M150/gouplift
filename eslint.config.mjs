import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import { sharedConfigs } from "./packages/shared/eslint-rules.mjs";

// One config for the whole repo, so `npx eslint` at the root checks every
// package. What packages/shared/src may import is in
// packages/shared/eslint-rules.mjs, next to the code it governs.
const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // The Next.js app is not at the root, so say where to find it.
    settings: { next: { rootDir: "apps/web/" } },
  },
  ...sharedConfigs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    "**/.next/**",
    "**/out/**",
    "**/build/**",
    "**/next-env.d.ts",
    // Written by `convex codegen`, and rewritten every time it runs.
    "packages/backend/convex/_generated/**",
  ]),
]);

export default eslintConfig;
