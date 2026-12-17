import { v } from "convex/values";

// How the browse page orders and pages a list of fundraisers. Shared so the
// menu on the page and the query behind it can't drift apart.

export const FUNDRAISER_SORTS = [
  "newest",
  "ending_soon",
  "most_raised",
  "closest_to_goal",
] as const;

export type FundraiserSort = (typeof FUNDRAISER_SORTS)[number];

export const DEFAULT_FUNDRAISER_SORT: FundraiserSort = "newest";

export const FUNDRAISER_SORT_LABELS: Record<FundraiserSort, string> = {
  newest: "Newest",
  ending_soon: "Ending soon",
  most_raised: "Most raised",
  closest_to_goal: "Closest to goal",
};

export const fundraiserSortValidator = v.union(
  v.literal("newest"),
  v.literal("ending_soon"),
  v.literal("most_raised"),
  v.literal("closest_to_goal"),
);

/** How many fundraisers the list shows at first, and each "Show more" adds. */
export const BROWSE_PAGE_SIZE = 12;

/** The most one list holds. The page reveals them BROWSE_PAGE_SIZE at a time. */
export const BROWSE_MAX = 60;

export interface SortableFundraiser {
  _creationTime: number;
  amountRaised: number;
  goalAmount: number;
  endDate?: number;
}

// Below its goal, how far along it is, from 0 to 1. A fundraiser that has
// reached its goal gets -1, so it comes after the ones still short of it:
// this list is for finding one to help over the line.
function shortfallProgress(f: SortableFundraiser): number {
  if (!(f.goalAmount > 0)) return 0;
  const progress = f.amountRaised / f.goalAmount;
  return progress >= 1 ? -1 : Math.max(0, progress);
}

/**
 * A copy of `items` in the order the browse page shows them. Ties, and
 * anything a rule can't tell apart, go newest first, so the order is the same
 * on every load.
 */
export function sortFundraisers<T extends SortableFundraiser>(
  items: readonly T[],
  sort: FundraiserSort,
): T[] {
  const newestFirst = (a: T, b: T) => b._creationTime - a._creationTime;

  const byRule: Record<FundraiserSort, (a: T, b: T) => number> = {
    newest: () => 0,
    // No end date means it never ends, so it comes last.
    ending_soon: (a, b) =>
      (a.endDate ?? Number.POSITIVE_INFINITY) -
      (b.endDate ?? Number.POSITIVE_INFINITY),
    most_raised: (a, b) => b.amountRaised - a.amountRaised,
    closest_to_goal: (a, b) => shortfallProgress(b) - shortfallProgress(a),
  };

  // Two fundraisers with no end date give Infinity - Infinity, NaN, which is
  // falsy, so they fall through to newest first like any other tie.
  return [...items].sort((a, b) => byRule[sort](a, b) || newestFirst(a, b));
}
