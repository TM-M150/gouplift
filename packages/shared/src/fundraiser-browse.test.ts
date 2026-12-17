import { describe, expect, it } from "vitest";
import {
  BROWSE_MAX,
  BROWSE_PAGE_SIZE,
  FUNDRAISER_SORT_LABELS,
  FUNDRAISER_SORTS,
  sortFundraisers,
  type SortableFundraiser,
} from "./fundraiser-browse";

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 10, 9);

function item(
  name: string,
  fields: Partial<SortableFundraiser> = {},
): SortableFundraiser & { name: string } {
  return {
    name,
    _creationTime: NOW,
    amountRaised: 0,
    goalAmount: 100_000,
    ...fields,
  };
}

const names = (list: { name: string }[]) => list.map((f) => f.name);

describe("sortFundraisers", () => {
  it("newest puts the latest creation first", () => {
    const list = [
      item("old", { _creationTime: NOW - 3 * DAY }),
      item("new", { _creationTime: NOW }),
      item("mid", { _creationTime: NOW - DAY }),
    ];
    expect(names(sortFundraisers(list, "newest"))).toEqual([
      "new",
      "mid",
      "old",
    ]);
  });

  it("ending soon puts the nearest end date first and open-ended ones last", () => {
    const list = [
      item("never"),
      item("later", { endDate: NOW + 30 * DAY }),
      item("soon", { endDate: NOW + 2 * DAY }),
    ];
    expect(names(sortFundraisers(list, "ending_soon"))).toEqual([
      "soon",
      "later",
      "never",
    ]);
  });

  it("two with no end date fall back to newest first", () => {
    const list = [
      item("a", { _creationTime: NOW - DAY }),
      item("b", { _creationTime: NOW }),
    ];
    expect(names(sortFundraisers(list, "ending_soon"))).toEqual(["b", "a"]);
  });

  it("most raised puts the biggest amount first, whatever the goal", () => {
    const list = [
      item("small", { amountRaised: 5_000, goalAmount: 10_000 }),
      item("big", { amountRaised: 90_000, goalAmount: 5_000_000 }),
    ];
    expect(names(sortFundraisers(list, "most_raised"))).toEqual([
      "big",
      "small",
    ]);
  });

  it("closest to goal ranks by share raised, and puts finished goals after", () => {
    const list = [
      item("quarter", { amountRaised: 25_000 }),
      item("done", { amountRaised: 150_000 }),
      item("nearly", { amountRaised: 95_000 }),
      item("none", { amountRaised: 0 }),
    ];
    expect(names(sortFundraisers(list, "closest_to_goal"))).toEqual([
      "nearly",
      "quarter",
      "none",
      "done",
    ]);
  });

  it("closest to goal copes with a goal that isn't usable", () => {
    const list = [
      item("broken", { goalAmount: 0, amountRaised: 500 }),
      item("half", { amountRaised: 50_000 }),
    ];
    expect(names(sortFundraisers(list, "closest_to_goal"))).toEqual([
      "half",
      "broken",
    ]);
  });

  it("breaks ties newest first, so the order is the same every time", () => {
    const list = [
      item("older", { _creationTime: NOW - DAY, amountRaised: 1_000 }),
      item("newer", { _creationTime: NOW, amountRaised: 1_000 }),
    ];
    for (const sort of FUNDRAISER_SORTS) {
      expect(names(sortFundraisers(list, sort))).toEqual(["newer", "older"]);
    }
  });

  it("doesn't change the list it was given", () => {
    const list = [
      item("a", { _creationTime: NOW - DAY }),
      item("b", { _creationTime: NOW }),
    ];
    sortFundraisers(list, "newest");
    expect(names(list)).toEqual(["a", "b"]);
  });
});

describe("the list sizes", () => {
  it("reveals a whole number of pages, so Show more never ends on a gap", () => {
    expect(BROWSE_MAX % BROWSE_PAGE_SIZE).toBe(0);
  });
});

describe("the sort labels", () => {
  it("has one for every sort", () => {
    for (const sort of FUNDRAISER_SORTS) {
      expect(FUNDRAISER_SORT_LABELS[sort]).toBeTruthy();
    }
  });
});
