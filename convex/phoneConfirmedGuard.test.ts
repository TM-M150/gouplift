/// <reference types="vite/client" />
import { describe, expect, it } from "vitest";

// Anyone who hasn't confirmed their phone number with a code counts as signed
// out on every server function. That holds only while every "who is signed in?"
// goes through convex/lib/phoneConfirmed.ts. A function that asked better-auth
// (or Convex's own sign-in state) directly would let an unconfirmed account
// carry on as before, and nothing else would fail. This reads the source of
// every server file and fails on one that does.

const sources = import.meta.glob("./**/*.ts", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

// Ways of asking who is signed in without the phone check.
const UNCHECKED_LOOKUPS = [
  /\bauthComponent\s*\.\s*(?:safeGetAuthUser|getAuthUser)\b/,
  /\.\s*auth\s*\.\s*getUserIdentity\b/,
];

function isComment(line: string): boolean {
  const start = line.trim();
  return (
    start.startsWith("//") || start.startsWith("*") || start.startsWith("/*")
  );
}

function isUncheckedLookup(line: string): boolean {
  return !isComment(line) && UNCHECKED_LOOKUPS.some((p) => p.test(line));
}

// The one place that decides, and the tests, which stand in for sign-in on
// purpose.
function isExempt(file: string): boolean {
  return (
    file === "./lib/phoneConfirmed.ts" ||
    file.startsWith("./_generated/") ||
    file.endsWith(".test.ts") ||
    file.endsWith(".fixtures.ts")
  );
}

function violations(files: Record<string, string>): string[] {
  const found: string[] = [];
  for (const [file, source] of Object.entries(files)) {
    if (isExempt(file)) continue;
    source.split("\n").forEach((line, index) => {
      if (isUncheckedLookup(line)) {
        found.push(`${file}:${index + 1}: ${line.trim()}`);
      }
    });
  }
  return found;
}

describe("who is signed in goes through convex/lib/phoneConfirmed.ts", () => {
  it("looks at the server's files (so an empty search can't pass)", () => {
    const files = Object.keys(sources);
    expect(files.length).toBeGreaterThan(40);
    expect(files).toContain("./lib/phoneConfirmed.ts");
    expect(files).toContain("./users.ts");
  });

  it("finds no server code that asks who is signed in without it", () => {
    expect(violations(sources)).toEqual([]);
  });

  it("is the one place that asks better-auth", () => {
    expect(sources["./lib/phoneConfirmed.ts"]).toMatch(
      /authComponent\.safeGetAuthUser\(/,
    );
    expect(sources["./lib/phoneConfirmed.ts"]).toMatch(
      /phoneNumberVerified === true/,
    );
  });
});

// The scan has to catch what it is for.
describe("the scan itself", () => {
  it.each([
    "const authUser = await authComponent.safeGetAuthUser(ctx);",
    "const authUser = await authComponent.getAuthUser(ctx);",
    "const me = await ctx.auth.getUserIdentity();",
    "const id = await context.auth . getUserIdentity();",
  ])("flags: %s", (line) => {
    expect(isUncheckedLookup(line)).toBe(true);
  });

  it.each([
    "const authUser = await safeGetConfirmedAuthUser(ctx);",
    "const other = await authComponent.getAnyUserById(ctx, id);",
    "// authComponent.safeGetAuthUser(ctx) would skip the check",
    " * ctx.auth.getUserIdentity() would skip the check",
  ])("leaves alone: %s", (line) => {
    expect(isUncheckedLookup(line)).toBe(false);
  });

  it("reports the file and line of an offender", () => {
    const result = violations({
      "./example.ts": "const a = 1;\nawait authComponent.safeGetAuthUser(ctx);\n",
      "./lib/phoneConfirmed.ts": "await authComponent.safeGetAuthUser(ctx);",
      "./thing.test.ts": "authComponent.safeGetAuthUser",
    });
    expect(result).toEqual([
      "./example.ts:2: await authComponent.safeGetAuthUser(ctx);",
    ]);
  });
});
