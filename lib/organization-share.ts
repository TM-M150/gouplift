// The picture that shows when a link to an organization is pasted into
// WhatsApp, Facebook, X or a message. It is the same wide card as a
// fundraiser's (lib/share-card.ts): the logo, the name, and what the
// organization's active fundraisers have raised between them. The picture
// itself is drawn by app/(dashboard)/organizations/[slug]/share-image/route.tsx;
// the rules for what it says live here so they can be tested.

import {
  formatMoney,
  organizationTotals,
  progressPercent,
  type FundraiserFigures,
  type OrganizationTotals,
} from "./organization-stats";
import { shareDescription } from "./share";
import type { ShareCardFigures } from "./share-card";

/** A short number for a text, so a change in any of its fields is a new address. */
function fingerprint(parts: ReadonlyArray<string | null | undefined>): string {
  let hash = 0x811c9dc5; // FNV-1a, 32 bits
  for (const char of parts.map((part) => part ?? "").join("\u0001")) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36);
}

/**
 * Where the card for an organization is served from. The address carries what
 * the card shows (its name, logo and wording, what its fundraisers have raised
 * and how many have given), so a change is a new address and no cache, ours
 * or WhatsApp's, can hand out the old picture for it.
 */
export function organizationShareCardPath(
  organization: {
    slug: string;
    name: string;
    description: string | null;
    logoUrl: string | null;
    isVerified: boolean;
  },
  fundraisers: ReadonlyArray<FundraiserFigures>,
): string {
  const totals = organizationTotals(fundraisers);
  const version = [
    fingerprint([
      organization.name,
      organization.description,
      organization.logoUrl,
      organization.isVerified ? "verified" : "",
    ]),
    totals.fundraisers,
    totals.donations,
    totals.byCurrency
      .map((total) => `${total.currency}${Math.round(total.raised)}`)
      .join("."),
  ].join("-");
  return `/organizations/${encodeURIComponent(organization.slug)}/share-image?v=${version}`;
}

/**
 * What the card says about the money, or null when the organization has no
 * active fundraiser (the card then shows its description instead). Only the
 * main currency is counted in the sum and the bar: shillings and dollars are
 * never added together, and the caption says which one it is when there is
 * more than one.
 */
export function organizationShareFigures(
  totals: OrganizationTotals,
): ShareCardFigures | null {
  const main = totals.byCurrency[0];
  if (!main) return null;

  const mixed = totals.byCurrency.length > 1;
  const fundraisers = `${totals.fundraisers} active ${totals.fundraisers === 1 ? "fundraiser" : "fundraisers"}`;

  // Nobody has given yet: lead with what they are asking for, not "Ksh 0".
  if (main.raised === 0 && totals.donations === 0) {
    return {
      headline: formatMoney(main.goal, main.currency),
      caption: mixed
        ? `goal in ${currencyWords(main.currency)}`
        : main.fundraisers === 1
          ? "goal"
          : "combined goal",
      barPercent: 0,
      status: "Be the first to give",
      donations: null,
    };
  }

  const percent = Math.round(
    main.goal > 0 ? (main.raised / main.goal) * 100 : 0,
  );
  const goals = main.fundraisers === 1 ? "its goal" : "their goals";

  return {
    headline: formatMoney(main.raised, main.currency),
    caption: `raised${mixed ? ` in ${currencyWords(main.currency)}` : ""}, ${percent.toLocaleString("en-KE")}% of ${goals}`,
    // A gift too small to move the bar still shows a sliver of it.
    barPercent:
      main.raised > 0
        ? Math.max(progressPercent(main.raised, main.goal), 3)
        : 0,
    status: fundraisers,
    donations: `${totals.donations.toLocaleString("en-KE")} ${totals.donations === 1 ? "donation" : "donations"}`,
  };
}

function currencyWords(currency: string): string {
  return currency === "USD" ? "US dollars" : "shillings";
}

/** The line under the name: whether GoUplift has verified it. */
export function organizationShareKind(organization: {
  isVerified: boolean;
}): string {
  return organization.isVerified ? "Verified organization" : "Organization";
}

/**
 * Its own words, for the card of an organization with no active fundraiser,
 * kept short enough for three lines of the card.
 */
export function organizationShareBlurb(organization: {
  name: string;
  description: string | null;
}): string {
  return shareDescription(
    [organization.description],
    `See ${organization.name} and its fundraisers on GoUplift.`,
    110,
  );
}
