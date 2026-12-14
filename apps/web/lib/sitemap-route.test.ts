import { afterEach, describe, expect, it, vi } from "vitest";

// A test for app/sitemap.ts, kept here because the tests only run from lib/.
// The route's own settings decide how often Convex is asked, and nothing in CI
// builds the site, so they are pinned down here.

const fetchQuery = vi.fn();

vi.mock("convex/nextjs", () => ({
  fetchQuery: (...args: unknown[]) => fetchQuery(...args),
}));

vi.mock("@gouplift/backend/api", () => ({
  api: {
    sitemap: {
      organizationPage: "organizationPage",
      fundraiserPage: "fundraiserPage",
    },
  },
}));

import sitemap, * as route from "../app/sitemap";

afterEach(() => {
  fetchQuery.mockReset();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function answer(reference: unknown) {
  if (reference === "organizationPage") {
    return {
      page: [
        { slug: "tumaini", updatedAt: Date.parse("2026-11-01T00:00:00Z") },
      ],
      isDone: true,
      continueCursor: "",
    };
  }
  return {
    page: [{ id: "k17abc", updatedAt: Date.parse("2026-11-10T08:00:00Z") }],
    isDone: true,
    continueCursor: "",
  };
}

describe("the sitemap route", () => {
  it("is made once an hour, not on every request", () => {
    // Convex's fetchQuery never uses a cache, so without `force-static` the
    // route is generated on every visit and `revalidate` does nothing.
    expect(route.dynamic).toBe("force-static");
    expect(route.revalidate).toBe(3600);
  });

  it("lists the organizations and fundraisers the database returns", async () => {
    fetchQuery.mockImplementation(async (reference) => answer(reference));
    const urls = (await sitemap()).map((entry) => entry.url);
    expect(urls).toContain("https://www.gouplift.africa/organizations/tumaini");
    expect(urls).toContain("https://www.gouplift.africa/fundraiser/k17abc");
  });

  describe("when the database can't be reached", () => {
    it("fails once the site is running, so the last good sitemap stays", async () => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      vi.stubEnv("NEXT_PHASE", "phase-production-server");
      fetchQuery.mockRejectedValue(new Error("Convex is down"));
      await expect(sitemap()).rejects.toThrow("Convex is down");
    });

    it("lists the fixed pages while the site is being built", async () => {
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      vi.stubEnv("NEXT_PHASE", "phase-production-build");
      fetchQuery.mockRejectedValue(new Error("Convex is down"));
      const urls = (await sitemap()).map((entry) => entry.url);
      expect(urls).toContain("https://www.gouplift.africa");
      expect(urls.some((url) => url.includes("/fundraiser/"))).toBe(false);
      expect(logged).toHaveBeenCalled();
    });
  });
});
