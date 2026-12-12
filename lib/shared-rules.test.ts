// @vitest-environment node
import { readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { ESLint } from "eslint";
import { SHARED_MAX_DEPTH } from "../eslint.config.mjs";

// shared/ is the folder the website, the backend and a future mobile app all
// use, so it must run anywhere. eslint.config.mjs says what it may import;
// these tests feed the rule examples to make sure it still refuses the wrong
// ones (and lets the right ones through), so a change to the config can't
// quietly switch it off. Not in shared/ itself, because it uses Node.

let eslint: ESLint;
beforeAll(() => {
  eslint = new ESLint({ cwd: process.cwd() });
});

/** What the two shared/ rules say about `code` written in `filePath`. */
async function problems(code: string, filePath: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages
    .filter(
      (m) =>
        m.ruleId === "no-restricted-imports" ||
        m.ruleId === "no-restricted-globals",
    )
    .map((m) => m.message);
}

const SHARED_FILE = "shared/probe.ts";
const SHARED_NESTED = "shared/validations/probe.ts";

describe("what shared/ may not import", () => {
  const refused: Array<[string, string, string, RegExp]> = [
    ["React", SHARED_FILE, `import React from "react";`, /can't use React/],
    [
      "a React hook",
      SHARED_FILE,
      `import { useState } from "react";`,
      /can't use React/,
    ],
    [
      "react-dom",
      SHARED_FILE,
      `import { createPortal } from "react-dom";`,
      /can't use React/,
    ],
    [
      "a React subpath",
      SHARED_FILE,
      `import { jsx } from "react/jsx-runtime";`,
      /can't use React/,
    ],
    [
      "Next.js",
      SHARED_FILE,
      `import Link from "next/link";`,
      /can't use Next\.js/,
    ],
    [
      "a Next.js type",
      SHARED_FILE,
      `import type { Metadata } from "next";`,
      /can't use Next\.js/,
    ],
    [
      "something re-exported from React",
      SHARED_FILE,
      `export { useState } from "react";`,
      /can't use React/,
    ],
    [
      "Sentry",
      SHARED_FILE,
      `import * as Sentry from "@sentry/nextjs";`,
      /may only import other shared files/,
    ],
    [
      "the Convex React client",
      SHARED_FILE,
      `import { useQuery } from "convex/react";`,
      /may only import other shared files/,
    ],
    [
      "a Node built-in",
      SHARED_FILE,
      `import { readFileSync } from "node:fs";`,
      /may only import other shared files/,
    ],
    [
      "a component",
      SHARED_FILE,
      `import { Button } from "@/components/ui/button";`,
      /may only import other shared files/,
    ],
    [
      "a file in lib/ (by its alias)",
      SHARED_FILE,
      `import { cn } from "@/lib/utils";`,
      /may only import other shared files/,
    ],
    [
      "a file in lib/ (by a relative path)",
      SHARED_FILE,
      `import { cn } from "../lib/utils";`,
      /reaches outside shared/,
    ],
    [
      "a file in convex/ (by a relative path)",
      SHARED_FILE,
      `import { api } from "../convex/_generated/api";`,
      /reaches outside shared/,
    ],
    [
      "a file outside shared/ from a folder inside it",
      SHARED_NESTED,
      `import { cn } from "../../lib/utils";`,
      /reaches outside shared/,
    ],
    [
      "vitest, in a file that isn't a test",
      SHARED_FILE,
      `import { it } from "vitest";`,
      /may only import other shared files/,
    ],
    [
      "React, in a test",
      "shared/probe.test.ts",
      `import React from "react";`,
      /can't use React/,
    ],
  ];

  for (const [what, filePath, code, message] of refused) {
    it(`refuses ${what}`, async () => {
      const found = await problems(code, filePath);
      expect(found.length, code).toBeGreaterThan(0);
      expect(found.join("\n"), code).toMatch(message);
    });
  }

  it("refuses the browser's globals", async () => {
    for (const name of [
      "window",
      "document",
      "localStorage",
      "sessionStorage",
      "navigator",
      "location",
    ]) {
      const found = await problems(`export const x = ${name};`, SHARED_FILE);
      expect(found.join("\n"), name).toContain(`There is no ${name}`);
    }
  });
});

describe("what shared/ may import", () => {
  const allowed: Array<[string, string, string]> = [
    ["zod", SHARED_FILE, `import { z } from "zod";`],
    [
      "Convex's value helpers",
      SHARED_FILE,
      `import { v } from "convex/values";`,
    ],
    ["a file beside it", SHARED_FILE, `import { phone } from "./phone";`],
    [
      "a shared file by its alias",
      SHARED_FILE,
      `import { phone } from "@/shared/phone";`,
    ],
    [
      "a shared file in a sibling folder",
      SHARED_NESTED,
      `import { counties } from "../constants/kenya-counties";`,
    ],
    [
      "a shared file one folder up",
      SHARED_NESTED,
      `import { phone } from "../phone";`,
    ],
    [
      "vitest, in a test",
      "shared/probe.test.ts",
      `import { it } from "vitest";`,
    ],
    [
      "vitest, in a test inside a folder",
      "shared/validations/probe.test.ts",
      `import { it } from "vitest";`,
    ],
  ];

  for (const [what, filePath, code] of allowed) {
    it(`allows ${what}`, async () => {
      expect(await problems(code, filePath), code).toEqual([]);
    });
  }
});

describe("outside shared/", () => {
  it("does not apply, so the website can still use React, Next.js and the browser", async () => {
    expect(
      await problems(
        `import React from "react"; import Link from "next/link"; export const x = window.location;`,
        "components/web/probe.tsx",
      ),
    ).toEqual([]);
    expect(
      await problems(`import { cn } from "./utils";`, "lib/probe.ts"),
    ).toEqual([]);
  });
});

describe("the files already in shared/", () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (/\.tsx?$/.test(entry.name)) files.push(path);
    }
  };
  walk("shared");

  it("are not nested deeper than the rule covers", () => {
    // A file deeper than this would match none of the shared/ blocks in
    // eslint.config.mjs and so be checked by nothing.
    const tooDeep = files.filter(
      (file) =>
        relative("shared", file).split(sep).length - 1 > SHARED_MAX_DEPTH,
    );
    expect(tooDeep).toEqual([]);
  });

  it("pass the rule", async () => {
    const results = await eslint.lintFiles(files);
    const broken = results.flatMap((result) =>
      result.messages
        .filter(
          (m) =>
            m.ruleId === "no-restricted-imports" ||
            m.ruleId === "no-restricted-globals",
        )
        .map(
          (m) =>
            `${relative(process.cwd(), result.filePath)}:${m.line} ${m.message}`,
        ),
    );
    expect(broken).toEqual([]);
  });
});
