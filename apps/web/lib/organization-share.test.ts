import { describe, expect, it } from "vitest";
import { organizationTotals } from "@gouplift/shared/organization-stats";
import {
  organizationShareBlurb,
  organizationShareCardPath,
  organizationShareFigures,
  organizationShareKind,
} from "./organization-share";

const organization = {
  slug: "wema-centre",
  name: "Wema Centre",
  description: "A children's home in Nairobi.",
  logoUrl: "https://example.convex.cloud/logo.png",
  isVerified: true,
};

// Intl puts a non-breaking space after "Ksh"; compare it as a plain space.
const plain = (figures: ReturnType<typeof organizationShareFigures>) =>
  figures && { ...figures, headline: figures.headline.replace(/\s/g, " ") };

const fundraiser = (
  overrides: Partial<{
    currency: string;
    goalAmount: number;
    amountRaised: number;
    donorCount: number;
  }> = {},
) => ({
  currency: "KES",
  goalAmount: 100000,
  amountRaised: 25000,
  donorCount: 10,
  ...overrides,
});

describe("where an organization's share card is served from", () => {
  it("is the organization's own address, then share-image", () => {
    expect(
      organizationShareCardPath(organization, organizationTotals([])),
    ).toMatch(/^\/organizations\/wema-centre\/share-image\?v=[0-9a-z]+-0-0-$/);
  });

  it("changes when anything the card shows changes, so no cache serves a stale card", () => {
    const base = organizationShareCardPath(
      organization,
      organizationTotals([fundraiser()]),
    );
    const changes = [
      organizationShareCardPath(
        { ...organization, name: "Wema" },
        organizationTotals([fundraiser()]),
      ),
      organizationShareCardPath(
        { ...organization, description: null },
        organizationTotals([fundraiser()]),
      ),
      organizationShareCardPath(
        { ...organization, logoUrl: null },
        organizationTotals([fundraiser()]),
      ),
      organizationShareCardPath(
        { ...organization, isVerified: false },
        organizationTotals([fundraiser()]),
      ),
      organizationShareCardPath(
        organization,
        organizationTotals([fundraiser({ amountRaised: 30000 })]),
      ),
      organizationShareCardPath(
        organization,
        organizationTotals([fundraiser({ donorCount: 11 })]),
      ),
      organizationShareCardPath(
        organization,
        organizationTotals([fundraiser(), fundraiser()]),
      ),
    ];
    for (const changed of changes) expect(changed).not.toBe(base);
  });

  it("stays the same when nothing changed", () => {
    expect(
      organizationShareCardPath(
        organization,
        organizationTotals([fundraiser()]),
      ),
    ).toBe(
      organizationShareCardPath(
        { ...organization },
        organizationTotals([fundraiser()]),
      ),
    );
  });

  it("escapes a slug that isn't plain", () => {
    expect(
      organizationShareCardPath(
        { ...organization, slug: "a b/c" },
        organizationTotals([]),
      ),
    ).toContain("/organizations/a%20b%2Fc/share-image");
  });
});

describe("what an organization's share card says about the money", () => {
  it("has nothing to say when there is no fundraiser to count", () => {
    expect(organizationShareFigures(organizationTotals([]))).toBeNull();
  });

  it("leads with what has been raised, with the bar and the counts", () => {
    const figures = plain(
      organizationShareFigures(
        organizationTotals([
          fundraiser(),
          fundraiser({
            goalAmount: 100000,
            amountRaised: 75000,
            donorCount: 30,
          }),
        ]),
      ),
    );
    expect(figures).toEqual({
      headline: "Ksh 100,000",
      caption: "raised, 50% of their goals",
      barPercent: 50,
      status: "2 fundraisers",
      donations: "40 donations",
    });
  });

  it("says its goal, not their goals, for one fundraiser", () => {
    const figures = organizationShareFigures(
      organizationTotals([fundraiser({ donorCount: 1 })]),
    );
    expect(figures).toMatchObject({
      caption: "raised, 25% of its goal",
      status: "1 fundraiser",
      donations: "1 donation",
    });
  });

  it("leads with the goal and an invitation until anyone has given", () => {
    const quiet = { amountRaised: 0, donorCount: 0 };
    const figures = plain(
      organizationShareFigures(
        organizationTotals([fundraiser(quiet), fundraiser(quiet)]),
      ),
    );
    expect(figures).toEqual({
      headline: "Ksh 200,000",
      caption: "combined goal",
      barPercent: 0,
      status: "Be the first to give",
      donations: null,
    });
  });

  it("calls it the goal, not the combined goal, for a single fundraiser", () => {
    const figures = organizationShareFigures(
      organizationTotals([fundraiser({ amountRaised: 0, donorCount: 0 })]),
    );
    expect(figures?.caption).toBe("goal");
  });

  it("fills the bar past the goal and shows the real percentage", () => {
    const figures = organizationShareFigures(
      organizationTotals([fundraiser({ amountRaised: 150000 })]),
    );
    expect(figures?.barPercent).toBe(100);
    expect(figures?.caption).toBe("raised, 150% of its goal");
  });

  it("keeps a sliver of the bar for a gift too small to move it", () => {
    const figures = organizationShareFigures(
      organizationTotals([fundraiser({ amountRaised: 10, donorCount: 1 })]),
    );
    expect(figures?.barPercent).toBe(3);
  });

  it("counts only the main currency, and says which one it is", () => {
    const figures = plain(
      organizationShareFigures(
        organizationTotals([
          fundraiser(),
          fundraiser({ currency: "USD", amountRaised: 1200, goalAmount: 3000 }),
        ]),
      ),
    );
    expect(figures).toMatchObject({
      headline: "Ksh 25,000",
      caption: "raised in shillings, 25% of its goal",
      // Gifts are a count, so every fundraiser's are in it.
      status: "2 fundraisers",
      donations: "20 donations",
    });
  });
});

describe("the words under an organization's name", () => {
  it("says whether it is verified", () => {
    expect(organizationShareKind({ isVerified: true })).toBe(
      "Verified organization",
    );
    expect(organizationShareKind({ isVerified: false })).toBe("Organization");
  });

  it("uses its own description, kept short", () => {
    expect(organizationShareBlurb(organization)).toBe(
      "A children's home in Nairobi.",
    );
    const long = organizationShareBlurb({
      ...organization,
      description: "word ".repeat(60),
    });
    expect(Array.from(long).length).toBeLessThanOrEqual(110);
    expect(long.endsWith("…")).toBe(true);
  });

  it("falls back to a line that names it when there is no description", () => {
    expect(organizationShareBlurb({ ...organization, description: null })).toBe(
      "See Wema Centre and its fundraisers on GoUplift.",
    );
  });
});
