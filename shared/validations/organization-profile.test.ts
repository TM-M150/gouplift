import { describe, expect, it } from "vitest";
import {
  MAX_DESCRIPTION_LENGTH,
  normaliseWebsite,
  organizationProfileSchema,
} from "./organization-profile";

describe("a website address", () => {
  it("is made into a link when it was typed without https://", () => {
    expect(normaliseWebsite("wemacentre.org")).toBe("https://wemacentre.org/");
    expect(normaliseWebsite("  www.wema.or.ke/about  ")).toBe(
      "https://www.wema.or.ke/about",
    );
  });

  it("keeps the scheme and path it was given", () => {
    expect(normaliseWebsite("http://wema.org/a?b=1")).toBe(
      "http://wema.org/a?b=1",
    );
    expect(normaliseWebsite("HTTPS://Wema.org")).toBe("https://wema.org/");
  });

  it.each([
    "",
    "   ",
    "javascript:alert(1)",
    "JAVASCRIPT:alert(1)",
    "data:text/html,<b>",
    "mailto:a@b.org",
    "ftp://wema.org",
    "https://user:pass@wema.org",
    "https://user@wema.org",
    "two words.org",
    "localhost",
    "https://localhost:3000",
    "wema.",
    "https://",
  ])("is not accepted: %j", (input) => {
    expect(normaliseWebsite(input)).toBeNull();
  });
});

describe("the profile form's rules", () => {
  it("tidies the description and normalises the website", () => {
    expect(
      organizationProfileSchema.parse({
        description: "  Hello\r\n\r\n\r\n\r\nthere \n",
        website: "wema.org",
      }),
    ).toEqual({ description: "Hello\n\nthere", website: "https://wema.org/" });
  });

  it("treats blank as removing", () => {
    expect(
      organizationProfileSchema.parse({ description: " \n ", website: "  " }),
    ).toEqual({ description: undefined, website: undefined });
  });

  it("says what is wrong with a description that is too long", () => {
    const result = organizationProfileSchema.safeParse({
      description: "a".repeat(MAX_DESCRIPTION_LENGTH + 1),
      website: "",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toMatch(/under 2000 characters/);
  });

  it("accepts a description of exactly the limit", () => {
    expect(
      organizationProfileSchema.safeParse({
        description: "a".repeat(MAX_DESCRIPTION_LENGTH),
        website: "",
      }).success,
    ).toBe(true);
  });

  it("says what is wrong with a website", () => {
    const result = organizationProfileSchema.safeParse({
      description: "",
      website: "javascript:alert(1)",
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toMatch(/valid website/);
    expect(result.error?.issues[0].path).toEqual(["website"]);
  });

  it("refuses an address that is too long", () => {
    const result = organizationProfileSchema.safeParse({
      description: "",
      website: `https://wema.org/${"a".repeat(200)}`,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].message).toMatch(/too long/);
  });
});
