import { describe, expect, it } from "vitest";
import {
  formatMonthYear,
  formatMoney,
  historyFromActive,
  organizationTotals,
  progressPercent,
} from "./organization-stats";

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

describe("how an organization's money is written", () => {
  // Intl puts a non-breaking space after "Ksh", so \s stands for it here.
  it("writes shillings as Ksh and dollars as US$, in whole units", () => {
    expect(formatMoney(400000, "KES")).toMatch(/^Ksh\s400,000$/);
    expect(formatMoney(3000, "USD")).toMatch(/^US\$3,000$/);
    expect(formatMoney(1234.56, "KES")).toMatch(/^Ksh\s1,235$/);
  });
});

describe("the history shown before the server can send one", () => {
  it("is only what is running, with nothing past", () => {
    const history = historyFromActive([fundraiser(), fundraiser()]);
    expect(history.totals).toEqual(
      organizationTotals([fundraiser(), fundraiser()]),
    );
    expect(history.past).toEqual([]);
    expect(history.pastCount).toBe(0);
    expect(history.partial).toBe(false);
  });
});

describe("how a month is written", () => {
  it("is the month and year", () => {
    expect(formatMonthYear(Date.parse("2026-03-15T09:00:00Z"))).toBe(
      "March 2026",
    );
  });

  it("goes by Nairobi time, three hours ahead of UTC", () => {
    // 22:30 UTC on 31 March is already 1 April in Nairobi.
    expect(formatMonthYear(Date.parse("2026-03-31T22:30:00Z"))).toBe(
      "April 2026",
    );
    // 20:59 UTC on 31 March is still 31 March there.
    expect(formatMonthYear(Date.parse("2026-03-31T20:59:00Z"))).toBe(
      "March 2026",
    );
  });
});

describe("what an organization's fundraisers add up to", () => {
  it("has nothing for an organization with no fundraisers", () => {
    expect(organizationTotals([])).toEqual({
      fundraisers: 0,
      donations: 0,
      byCurrency: [],
    });
  });

  it("adds the money, the goals and the gifts of its fundraisers", () => {
    const totals = organizationTotals([
      fundraiser(),
      fundraiser({ goalAmount: 50000, amountRaised: 5000, donorCount: 3 }),
    ]);
    expect(totals.fundraisers).toBe(2);
    expect(totals.donations).toBe(13);
    expect(totals.byCurrency).toEqual([
      { currency: "KES", raised: 30000, goal: 150000, fundraisers: 2 },
    ]);
  });

  it("never adds shillings and dollars together", () => {
    const totals = organizationTotals([
      fundraiser({ currency: "USD", amountRaised: 1200, goalAmount: 3000 }),
      fundraiser(),
    ]);
    expect(totals.byCurrency).toEqual([
      { currency: "KES", raised: 25000, goal: 100000, fundraisers: 1 },
      { currency: "USD", raised: 1200, goal: 3000, fundraisers: 1 },
    ]);
    // Gifts are a count, so they do add up.
    expect(totals.donations).toBe(20);
  });

  it("puts the currency with more fundraisers first", () => {
    const totals = organizationTotals([
      fundraiser({ currency: "USD" }),
      fundraiser({ currency: "USD" }),
      fundraiser(),
    ]);
    expect(totals.byCurrency.map((total) => total.currency)).toEqual([
      "USD",
      "KES",
    ]);
  });

  it("ignores amounts that are below zero", () => {
    const totals = organizationTotals([
      fundraiser({ amountRaised: -5, donorCount: -2, goalAmount: -1 }),
    ]);
    expect(totals.donations).toBe(0);
    expect(totals.byCurrency[0]).toMatchObject({ raised: 0, goal: 0 });
  });
});

describe("how far along a bar is", () => {
  it("is a whole percent from 0 to 100", () => {
    expect(progressPercent(25000, 100000)).toBe(25);
    expect(progressPercent(0, 100000)).toBe(0);
  });

  it("is full past the goal", () => {
    expect(progressPercent(150000, 100000)).toBe(100);
  });

  it("is empty when there is no goal", () => {
    expect(progressPercent(500, 0)).toBe(0);
  });
});
