// What an organization's page and its share card say about its fundraisers,
// worked out from the fundraisers themselves. Kept here, apart from the pages,
// so the sums can be tested. The totals are for every fundraiser that counts
// (see loadPublicOrganizationHistory), not only the ones running now.

export type FundraiserCurrency = "KES" | "USD";

export type FundraiserFigures = {
  currency: string;
  goalAmount: number;
  amountRaised: number;
  donorCount: number;
};

export type CurrencyTotal = {
  currency: FundraiserCurrency;
  raised: number;
  goal: number;
  fundraisers: number;
};

export type OrganizationTotals = {
  /** How many fundraisers it has had, in any currency. */
  fundraisers: number;
  /** Gifts to all of them: a count, so it adds up across currencies. */
  donations: number;
  /**
   * Money, one total for each currency. Shillings and dollars are never added
   * together. The currency with the most fundraisers comes first (shillings
   * on a tie).
   */
  byCurrency: CurrencyTotal[];
};

/** "Ksh 400,000" or "US$3,000": whole units, as the rest of the site writes them. */
export function formatMoney(amount: number, currency: string): string {
  return new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: currency === "USD" ? "USD" : "KES",
    maximumFractionDigits: 0,
  }).format(amount);
}

/**
 * "March 2026": a month and a year, in Nairobi time, for "on GoUplift since"
 * and when a fundraiser ended.
 */
export function formatMonthYear(ms: number): string {
  return new Intl.DateTimeFormat("en-KE", {
    month: "long",
    year: "numeric",
    timeZone: "Africa/Nairobi",
  }).format(ms);
}

export function organizationTotals(
  fundraisers: ReadonlyArray<FundraiserFigures>,
): OrganizationTotals {
  const totals = new Map<FundraiserCurrency, CurrencyTotal>();
  let donations = 0;

  for (const fundraiser of fundraisers) {
    const currency: FundraiserCurrency =
      fundraiser.currency === "USD" ? "USD" : "KES";
    const total = totals.get(currency) ?? {
      currency,
      raised: 0,
      goal: 0,
      fundraisers: 0,
    };
    total.raised += Math.max(0, fundraiser.amountRaised);
    total.goal += Math.max(0, fundraiser.goalAmount);
    total.fundraisers += 1;
    totals.set(currency, total);
    donations += Math.max(0, Math.round(fundraiser.donorCount));
  }

  return {
    fundraisers: fundraisers.length,
    donations,
    byCurrency: [...totals.values()].sort(
      (a, b) =>
        b.fundraisers - a.fundraisers || (a.currency === "KES" ? -1 : 1),
    ),
  };
}

/**
 * What the page shows until the server can send an organization's history: only
 * the fundraisers running now, as it did before there was one. A site that is
 * updated before the server is then still a working page, not an error.
 */
export function historyFromActive(
  fundraisers: ReadonlyArray<FundraiserFigures>,
) {
  return {
    totals: organizationTotals(fundraisers),
    partial: false,
    past: [] as never[],
    pastCount: 0,
  };
}

/** How far along a fundraiser (or a total) is, 0 to 100, for a progress bar. */
export function progressPercent(raised: number, goal: number): number {
  if (!(goal > 0)) return 0;
  return Math.min(100, Math.max(0, Math.round((raised / goal) * 100)));
}
