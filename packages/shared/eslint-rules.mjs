// ---------------------------------------------------------------------------
// The rules for packages/shared/src
//
// The website, the backend (Convex) and, later, the mobile app all use the
// code in this package, so it has to run anywhere. Inside src/ you may import:
//   * other files in src/ (with a relative path),
//   * the packages in SHARED_PACKAGES below,
// and nothing else: no React, no Next.js, no Sentry, no Node built-ins, nothing
// from apps/ or from the backend package, and no browser globals.
//
// To allow another package, add it to SHARED_PACKAGES, but only after checking
// it runs in a browser, in Convex and in React Native. (Also list it in this
// package's package.json.)
//
// The root eslint.config.mjs includes `sharedConfigs`. eslint-rules.test.ts
// feeds the rules examples, so a change here can't quietly switch them off.
// ---------------------------------------------------------------------------
export const SHARED_PACKAGES = ["zod", "convex/values"];

// What a name in shared code may not reach for, and what to do about it.
const BROWSER_GLOBALS = [
  "window",
  "document",
  "localStorage",
  "sessionStorage",
  "navigator",
  "location",
];

/**
 * The import and global rules for a file in packages/shared/src.
 *
 * `depth` is how many folders down from src/ the file is (0 for src/phone.ts,
 * 1 for src/validations/auth.ts), because a relative import that climbs out
 * of src/ needs one more "../" for each folder. Test files may also import
 * vitest.
 */
function sharedRules(depth, { tests = false } = {}) {
  // Start of an import that is allowed: another shared file, or a package from
  // the list. Anything else is refused by the last pattern below.
  const allowedStart = [
    String.raw`\.{1,2}/`,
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
              "The shared package can't use React: the backend and a mobile app use this code too. Keep React in apps/web/components/.",
          },
          {
            regex: "^next(/|$)",
            message:
              "The shared package can't use Next.js: the backend and a mobile app use this code too. Keep Next.js code in apps/web/.",
          },
          {
            // One "../" more than the file is deep climbs out of src/.
            regex: String.raw`^(\.\./){${depth + 1},}`,
            message:
              "This reaches outside packages/shared/src. Shared code may only import other files in that folder.",
          },
          {
            // React and Next.js have their own messages above.
            regex: `^(?!${allowedStart}|react(-dom)?(/|$)|next(/|$)).`,
            message:
              "Shared code may only import other shared files and the packages listed in SHARED_PACKAGES (packages/shared/eslint-rules.mjs).",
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

// Deepest folder nesting inside src/ that the rules above cover. A test
// (eslint-rules.test.ts) fails if a file is put deeper, so it can't slip past
// the rule.
export const SHARED_MAX_DEPTH = 3;

export const sharedConfigs = Array.from(
  { length: SHARED_MAX_DEPTH + 1 },
  (_, depth) => {
    const folders = "*/".repeat(depth);
    return [
      {
        name: `shared source, ${depth} folders down`,
        files: [`packages/shared/src/${folders}*.{ts,tsx}`],
        rules: sharedRules(depth),
      },
      {
        // Later than the one above, so it wins for test files.
        name: `shared tests, ${depth} folders down`,
        files: [`packages/shared/src/${folders}*.test.{ts,tsx}`],
        rules: sharedRules(depth, { tests: true }),
      },
    ];
  },
).flat();
