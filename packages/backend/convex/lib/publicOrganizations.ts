import type { QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { isCountryCode } from "@gouplift/shared/countries";
import type { OrganizationType } from "@gouplift/shared/organization-verification";
import { organizationTotals } from "@gouplift/shared/organization-stats";
import { isPubliclyVisible as isFundraiserPubliclyVisible } from "./fundraiserAccess";

// The single place that decides what the outside world may see of an
// organization and its fundraisers. Everything public — the organization
// page, the browse and search lists, and (next) the /api/v1 HTTP routes and
// embeds — builds its response from the functions below instead of returning
// database documents, so a field added to the schema later (contact details,
// registration numbers, review notes) is private until someone deliberately
// adds it here.
//
// Conventions: a value that isn't set is `null`, not missing, so the same
// shape serializes cleanly to JSON; images are always resolved to a URL.

export const PUBLIC_FUNDRAISER_LIMIT = 24;
// How many past fundraisers the organization page lists.
export const PUBLIC_PAST_FUNDRAISER_LIMIT = 12;
// The most fundraisers of one organization read to work out its history. A
// page is read by every visitor, so this is a ceiling, not a guess at what
// organizations have: past it the totals say "at least" (see `partial`).
export const PUBLIC_HISTORY_SCAN_LIMIT = 300;
const STORY_SNIPPET_LENGTH = 280;

// Rejected organizations are hidden everywhere, and so are suspended ones
// (taken down while staff look into them). Unverified and pending ones stay
// visible (carrying isVerified: false) so the page works while an admin is
// still reviewing the documents.
export function isPubliclyVisible(org: Doc<"organizations">): boolean {
  return org.verificationStatus !== "REJECTED" && org.isSuspended !== true;
}

// Only http(s) links are ever handed out, so a stored "javascript:" URL can't
// end up in an href on someone else's page.
export function safeWebsite(website?: string): string | null {
  if (!website) return null;
  try {
    const url = new URL(website);
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.href
      : null;
  } catch {
    return null;
  }
}

async function resolveImageUrl(
  ctx: QueryCtx,
  storageId: Id<"_storage"> | undefined,
  externalUrl: string | undefined,
): Promise<string | null> {
  if (storageId) {
    const stored = await ctx.storage.getUrl(storageId);
    if (stored) return stored;
  }
  return externalUrl ?? null;
}

// A short plain-text teaser. Public lists never carry a full story: those can
// run long, and the full text belongs on the fundraiser's own page.
function snippet(text: string, max: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  const trimmed = lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${trimmed.trimEnd()}…`;
}

export async function toPublicOrganizationSummary(
  ctx: QueryCtx,
  org: Doc<"organizations">,
) {
  return {
    _id: org._id,
    slug: org.slug,
    name: org.name,
    description: org.description ?? null,
    isVerified: org.verificationStatus === "VERIFIED",
    logoUrl: await resolveImageUrl(ctx, org.logoStorageId, org.logoUrl),
  };
}

// What a verified organization's page says about who it is, so a visitor can
// see it is real and look it up for themselves. Null until GoUplift has
// verified it: before that, all of this is only what the organization typed.
//
// The type and the date are GoUplift's own record. The registration number and
// the country are what the organization typed, so they are shown only once a
// reviewer has ticked REGISTRATION_DETAILS_MATCH (the certificate says the
// same), and never for "Other": we can't say which register that is, and
// nothing says the number isn't a person's.
//
// Never added here: the contact details, the owners, the PIN, the risk rating,
// the documents or anything a reviewer wrote.
export function toPublicRegistration(org: Doc<"organizations">) {
  if (org.verificationStatus !== "VERIFIED") return null;

  const type: OrganizationType | null =
    org.organizationType && org.organizationType !== "OTHER"
      ? org.organizationType
      : null;
  const confirmed =
    type !== null &&
    org.confirmedChecks?.includes("REGISTRATION_DETAILS_MATCH") === true;

  const number = org.registrationNumber?.trim();
  const country = org.registeredCountry?.trim().toUpperCase();

  return {
    organizationType: type,
    registrationNumber: confirmed && number ? number : null,
    registeredCountry:
      confirmed && country && isCountryCode(country) ? country : null,
    verifiedAt: org.verifiedAt ?? null,
  };
}

export async function toPublicOrganization(
  ctx: QueryCtx,
  org: Doc<"organizations">,
) {
  return {
    ...(await toPublicOrganizationSummary(ctx, org)),
    registration: toPublicRegistration(org),
    website: safeWebsite(org.website),
    heroImageUrl: await resolveImageUrl(
      ctx,
      org.heroImageStorageId,
      org.heroImageUrl,
    ),
    heroVideoUrl: org.heroVideoUrl ?? null,
    createdAt: org.createdAt,
  };
}

// The organization a fundraiser is run for, as the public sees it, or null:
// the fundraiser has none, or it is one that isn't shown (a rejected one). Only
// the summary is returned, so nothing private about it can ride along.
export async function loadPublicOrganizationById(
  ctx: QueryCtx,
  organizationId: Id<"organizations"> | undefined,
) {
  if (!organizationId) return null;
  const org = await ctx.db.get(organizationId);
  if (!org || !isPubliclyVisible(org)) return null;
  return await toPublicOrganizationSummary(ctx, org);
}

export async function loadPublicOrganizationBySlug(
  ctx: QueryCtx,
  slug: string,
) {
  const org = await ctx.db
    .query("organizations")
    .withIndex("by_slug", (q) => q.eq("slug", slug))
    .first();
  if (!org || !isPubliclyVisible(org)) return null;
  return await toPublicOrganization(ctx, org);
}

export type PublicOrganization = NonNullable<
  Awaited<ReturnType<typeof loadPublicOrganizationBySlug>>
>;
export type PublicFundraiser = Awaited<
  ReturnType<typeof loadPublicFundraisers>
>[number];

// Active, non-private fundraisers of a publicly visible organization, newest
// first. Bounded: this list is read by every visitor to an organization page,
// and will be read by every site that embeds one.
export async function loadPublicFundraisers(
  ctx: QueryCtx,
  organizationId: Id<"organizations">,
  limit: number = PUBLIC_FUNDRAISER_LIMIT,
) {
  const org = await ctx.db.get(organizationId);
  if (!org || !isPubliclyVisible(org)) return [];

  const fundraisers = await ctx.db
    .query("fundraisers")
    .withIndex("by_organizationId_and_status_and_isPrivate", (q) =>
      q
        .eq("organizationId", organizationId)
        .eq("status", "ACTIVE")
        .eq("isPrivate", false),
    )
    // Not a suspended one: it is off the public site while staff look into it.
    .filter((q) => q.neq(q.field("isFlagged"), true))
    .order("desc")
    .take(Math.min(limit, PUBLIC_FUNDRAISER_LIMIT));

  return await Promise.all(
    fundraisers.map((fundraiser) => toPublicFundraiser(ctx, fundraiser)),
  );
}

// One fundraiser as the public sees it in a list. Never the full story, the
// creator, the beneficiary or anything else on the document.
async function toPublicFundraiser(
  ctx: QueryCtx,
  fundraiser: Doc<"fundraisers">,
) {
  return {
    _id: fundraiser._id,
    title: fundraiser.title,
    tagline: fundraiser.tagline ?? null,
    storySnippet: snippet(fundraiser.story, STORY_SNIPPET_LENGTH),
    type: fundraiser.type,
    currency: fundraiser.currency,
    goalAmount: fundraiser.goalAmount,
    amountRaised: fundraiser.amountRaised,
    donorCount: fundraiser.donorCount,
    location: fundraiser.location ?? null,
    coverImageUrl: await resolveImageUrl(
      ctx,
      fundraiser.coverImageStorageId,
      fundraiser.coverImage,
    ),
  };
}

// Fundraisers that count towards what an organization has raised in all: the
// ones that took (or are taking) donations. A cancelled one is left out: it
// didn't run its course, and what happened to its money isn't ours to claim.
const COUNTED_STATUSES: ReadonlySet<string> = new Set([
  "ACTIVE",
  "PAUSED",
  "COMPLETED",
  "EXPIRED",
]);
// Fundraisers that have finished, for the "past fundraisers" list.
const ENDED_STATUSES: ReadonlySet<string> = new Set(["COMPLETED", "EXPIRED"]);

export type PublicPastFundraiser = Awaited<
  ReturnType<typeof toPublicFundraiser>
> & {
  /** When it stopped taking donations. */
  endedAt: number;
};

/**
 * What an organization has done over time, as the public sees it: totals for
 * all of its fundraisers that count (see COUNTED_STATUSES) and the most
 * recently ended ones.
 *
 * Only fundraisers anyone could open count, so a private or suspended one adds
 * nothing to the total and is not listed. The numbers are the ones its own
 * fundraiser pages show.
 *
 * Bounded like the active list: at most PUBLIC_HISTORY_SCAN_LIMIT of the
 * organization's newest fundraisers are read, and when it has more than that
 * `partial` is true and the totals are a lower bound.
 */
export async function loadPublicOrganizationHistory(
  ctx: QueryCtx,
  organizationId: Id<"organizations">,
) {
  const none = {
    totals: organizationTotals([]),
    partial: false,
    past: [] as PublicPastFundraiser[],
    pastCount: 0,
  };
  const org = await ctx.db.get(organizationId);
  if (!org || !isPubliclyVisible(org)) return none;

  const read = await ctx.db
    .query("fundraisers")
    .withIndex("by_organizationId", (q) =>
      q.eq("organizationId", organizationId),
    )
    .order("desc")
    .take(PUBLIC_HISTORY_SCAN_LIMIT + 1);
  const partial = read.length > PUBLIC_HISTORY_SCAN_LIMIT;

  const counted = read
    .slice(0, PUBLIC_HISTORY_SCAN_LIMIT)
    .filter(
      (fundraiser) =>
        COUNTED_STATUSES.has(fundraiser.status) &&
        isFundraiserPubliclyVisible(fundraiser),
    );

  const ended = counted
    .filter((fundraiser) => ENDED_STATUSES.has(fundraiser.status))
    .map((fundraiser) => ({
      fundraiser,
      endedAt:
        fundraiser.closedAt ?? fundraiser.endDate ?? fundraiser.updatedAt,
    }))
    .sort((a, b) => b.endedAt - a.endedAt);

  const past = await Promise.all(
    ended
      .slice(0, PUBLIC_PAST_FUNDRAISER_LIMIT)
      .map(async ({ fundraiser, endedAt }): Promise<PublicPastFundraiser> => ({
        ...(await toPublicFundraiser(ctx, fundraiser)),
        endedAt,
      })),
  );

  return {
    totals: organizationTotals(counted),
    partial,
    past,
    pastCount: ended.length,
  };
}

export type PublicOrganizationHistory = Awaited<
  ReturnType<typeof loadPublicOrganizationHistory>
>;
