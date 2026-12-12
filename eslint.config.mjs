import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// ---------------------------------------------------------------------------
// shared/
//
// The website, the backend (Convex) and, later, a mobile app all use the code
// in shared/, so it has to run anywhere. Inside it you may import:
//   * other files in shared/,
//   * the packages in SHARED_PACKAGES below,
// and nothing else: no React, no Next.js, no Sentry, no Node built-ins, no
// files from lib/, components/, app/ or convex/, and no browser globals.
//
// To allow another package, add it to SHARED_PACKAGES, but only after checking
// it runs in a browser, in Convex and in React Native.
// ---------------------------------------------------------------------------
const SHARED_PACKAGES = ["zod", "convex/values"];

// What a name in shared/ may not reach for, and what to do about it.
const BROWSER_GLOBALS = [
  "window",
  "document",
  "localStorage",
  "sessionStorage",
  "navigator",
  "location",
];

/**
 * The import and global rules for a file in shared/.
 *
 * `depth` is how many folders down from shared/ the file is (0 for
 * shared/phone.ts, 1 for shared/validations/auth.ts), because a relative
 * import that climbs out of shared/ needs one more "../" for each folder.
 * Test files may also import vitest.
 */
function sharedRules(depth, { tests = false } = {}) {
  // Start of an import that is allowed: another shared file, or a package from
  // the list. Anything else is refused by the last pattern below.
  const allowedStart = [
    String.raw`\.{1,2}/`,
    "@/shared/",
    ...SHARED_PACKAGES.map((name) => `${name}(/|$)`),
    ...(tests ? ["vitest(/|$)"] : []),
  ].join("|");

  return {
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          {
            regex: "^react(-dom)?(/|$)",
            message:
              "shared/ can't use React: a mobile app and the backend use this code too. Keep React in components/.",
          },
          {
            regex: "^next(/|$)",
            message:
              "shared/ can't use Next.js: a mobile app and the backend use this code too. Keep Next.js code in app/ or lib/.",
          },
          {
            // One "../" more than the file is deep climbs out of shared/.
            regex: String.raw`^(\.\./){${depth + 1},}`,
            message:
              "This reaches outside shared/. shared/ may only import other files in shared/.",
          },
          {
            // React and Next.js have their own messages above.
            regex: `^(?!${allowedStart}|react(-dom)?(/|$)|next(/|$)).`,
            message:
              "shared/ may only import other shared files and the packages listed in SHARED_PACKAGES (eslint.config.mjs).",
          },
        ],
      },
    ],
    "no-restricted-globals": [
      "error",
      ...BROWSER_GLOBALS.map((name) => ({
        name,
        message: `There is no ${name} in the backend or a mobile app. Pass what you need in as an argument.`,
      })),
    ],
  };
}

// Deepest folder nesting inside shared/ that the rules above cover. A test
// (lib/shared-rules.test.ts) fails if a file is put deeper, so it can't slip
// past the rule.
export const SHARED_MAX_DEPTH = 3;

const sharedConfigs = Array.from(
  { length: SHARED_MAX_DEPTH + 1 },
  (_, depth) => {
    const folders = "*/".repeat(depth);
    return [
      {
        name: `shared/ source, ${depth} folders down`,
        files: [`shared/${folders}*.{ts,tsx}`],
        rules: sharedRules(depth),
      },
      {
        // Later than the one above, so it wins for test files.
        name: `shared/ tests, ${depth} folders down`,
        files: [`shared/${folders}*.test.{ts,tsx}`],
        rules: sharedRules(depth, { tests: true }),
      },
    ];
  },
).flat();

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  ...sharedConfigs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Written by `convex codegen`, and rewritten every time it runs.
    "convex/_generated/**",
  ]),
]);

export default eslintConfig;
