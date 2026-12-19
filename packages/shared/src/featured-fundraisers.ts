// Which fundraisers the homepage features. The slideshow beside the hero shows
// a few, and which few changes every Monday so each one gets a turn. The
// choice is a plain function of the date and the list, so it can be tested
// without a database and gives the same answer to every visitor in the week.

/** How many fundraisers the hero slideshow shows. */
export const SPOTLIGHT_COUNT = 5;

/** How many more the "Find a cause" grid shows under it. */
export const FEATURED_GRID_COUNT = 6;

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;

// Kenya is UTC+3 all year (no daylight saving).
const NAIROBI_OFFSET_MS = 3 * HOUR_MS;

// 1 January 1970, the clock's zero, was a Thursday. This many days later is
// the first Monday, so weeks are counted from a Monday.
const FIRST_MONDAY_MS = 4 * DAY_MS;

/**
 * The number of the week a moment falls in, counting Monday 00:00 to Sunday
 * 23:59 in Nairobi. It goes up by one each Monday morning there.
 */
export function weekNumber(now: number): number {
  return Math.floor((now + NAIROBI_OFFSET_MS - FIRST_MONDAY_MS) / WEEK_MS);
}

/**
 * The slideshow's fundraisers for a week: `count` of the pool, in a window
 * that moves along by `count` each week and wraps round to the start, so every
 * fundraiser in the pool is shown once before any is shown twice.
 *
 * The pool is put in a fixed order first (oldest first), so the result doesn't
 * depend on the order it came in. A pool of `count` or fewer is shown whole.
 * A fundraiser that joins or leaves the pool part-way through a week can move
 * the window by one place until Monday.
 */
export function pickSpotlight<T extends { _id: string; _creationTime: number }>(
  pool: readonly T[],
  week: number,
  count: number = SPOTLIGHT_COUNT,
): T[] {
  const ordered = [...pool].sort(
    (a, b) =>
      a._creationTime - b._creationTime ||
      (a._id < b._id ? -1 : a._id > b._id ? 1 : 0),
  );
  if (ordered.length <= count) return ordered;

  // `week` can be negative for a date before 1970, so keep the remainder
  // positive.
  const start =
    (((week * count) % ordered.length) + ordered.length) % ordered.length;
  return Array.from(
    { length: count },
    (_, i) => ordered[(start + i) % ordered.length],
  );
}
