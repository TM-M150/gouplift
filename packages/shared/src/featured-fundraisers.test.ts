import { describe, expect, it } from "vitest";

import {
  pickSpotlight,
  SPOTLIGHT_COUNT,
  weekNumber,
} from "./featured-fundraisers";

const HOUR = 60 * 60 * 1000;

describe("weekNumber", () => {
  // Monday 14 December 2026 00:00 in Nairobi is Sunday 13 December 21:00 UTC.
  const MONDAY_START = Date.UTC(2026, 11, 13, 21, 0, 0);

  it("goes up by one at Monday 00:00 in Nairobi, not at midnight UTC", () => {
    const before = weekNumber(MONDAY_START - 1);
    expect(weekNumber(MONDAY_START)).toBe(before + 1);
    // Midnight UTC on the Monday is already 03:00 there: same week.
    expect(weekNumber(Date.UTC(2026, 11, 14, 0, 0, 0))).toBe(before + 1);
  });

  it("is the same from Monday morning to Sunday night", () => {
    const week = weekNumber(MONDAY_START);
    // Sunday 20 December 23:59 in Nairobi.
    const sundayNight = MONDAY_START + 7 * 24 * HOUR - 60_000;
    expect(weekNumber(sundayNight)).toBe(week);
    expect(weekNumber(sundayNight + 60_000)).toBe(week + 1);
  });

  it("counts a Sunday evening in Nairobi that is still Sunday in UTC as the old week", () => {
    // Sunday 13 December 20:59 UTC is 23:59 in Nairobi.
    expect(weekNumber(Date.UTC(2026, 11, 13, 20, 59, 59))).toBe(
      weekNumber(MONDAY_START) - 1,
    );
  });
});

const make = (n: number) => ({
  _id: `f${String(n).padStart(2, "0")}`,
  _creationTime: n,
});
const pool = (size: number) =>
  Array.from({ length: size }, (_, i) => make(i + 1));
const ids = (items: { _id: string }[]) => items.map((item) => item._id);

describe("pickSpotlight", () => {
  it("shows the whole pool, oldest first, when there are five or fewer", () => {
    expect(ids(pickSpotlight([make(3), make(1), make(2)], 123))).toEqual([
      "f01",
      "f02",
      "f03",
    ]);
    expect(pickSpotlight([], 7)).toEqual([]);
    expect(pickSpotlight(pool(SPOTLIGHT_COUNT), 99)).toHaveLength(
      SPOTLIGHT_COUNT,
    );
  });

  it("shows five, and the same five all week", () => {
    const picked = pickSpotlight(pool(12), 4);
    expect(picked).toHaveLength(5);
    expect(ids(pickSpotlight(pool(12), 4))).toEqual(ids(picked));
  });

  it("does not depend on the order the pool arrives in", () => {
    const shuffled = [...pool(12)].reverse();
    expect(ids(pickSpotlight(shuffled, 6))).toEqual(
      ids(pickSpotlight(pool(12), 6)),
    );
  });

  it("moves along by five each week and wraps round", () => {
    expect(ids(pickSpotlight(pool(12), 0))).toEqual([
      "f01",
      "f02",
      "f03",
      "f04",
      "f05",
    ]);
    expect(ids(pickSpotlight(pool(12), 1))).toEqual([
      "f06",
      "f07",
      "f08",
      "f09",
      "f10",
    ]);
    expect(ids(pickSpotlight(pool(12), 2))).toEqual([
      "f11",
      "f12",
      "f01",
      "f02",
      "f03",
    ]);
  });

  it("gives every fundraiser a turn before any gets a second one", () => {
    const size = 12;
    const weeks = Math.ceil(size / SPOTLIGHT_COUNT);
    const seen = new Set<string>();
    for (let week = 0; week < weeks; week++) {
      for (const id of ids(pickSpotlight(pool(size), 1000 + week)))
        seen.add(id);
    }
    expect(seen.size).toBe(size);
  });

  it("never shows the same fundraiser twice in one week", () => {
    for (let size = 6; size <= 20; size++) {
      for (let week = 0; week < 10; week++) {
        const picked = ids(pickSpotlight(pool(size), week));
        expect(new Set(picked).size).toBe(picked.length);
      }
    }
  });

  it("breaks a tie on creation time by id, so the order is fixed", () => {
    const a = { _id: "b", _creationTime: 1 };
    const b = { _id: "a", _creationTime: 1 };
    expect(ids(pickSpotlight([a, b], 0))).toEqual(["a", "b"]);
  });

  it("copes with a negative week and does not change what it is given", () => {
    const input = pool(8);
    const copy = [...input];
    expect(pickSpotlight(input, -3)).toHaveLength(5);
    expect(input).toEqual(copy);
  });
});
