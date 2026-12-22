import { cache } from "react";
import { notFound } from "next/navigation";
import { fetchQuery } from "convex/nextjs";
import { connection } from "next/server";
import { api } from "@gouplift/backend/api";
import type { Id } from "@gouplift/backend/dataModel";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import Image from "next/image";
import { cn } from "@/lib/utils";
import type { Metadata } from "next";
import { JsonLd } from "@/components/web/json-ld";
import { DonationStatusBanner } from "@/components/web/donate/donation-status-banner";
import {
  DonateProvider,
  DonateTrigger,
} from "@/components/web/donate/donate-provider";
import {
  MobileDonateBar,
  MobileDonateSummary,
} from "@/components/web/donate/mobile-donate";
import { DonationPopup } from "@/components/web/fundraiser/donation-popup";
import { EditFundraiserButton } from "@/components/web/fundraiser/edit-fundraiser-button";
import { FundraiserComments } from "@/components/web/fundraiser/fundraiser-comments";
import { FundraiserOrganization } from "@/components/web/fundraiser/fundraiser-organization";
import { FundraiserUpdates } from "@/components/web/fundraiser/fundraiser-updates";
import { LiveFundraiserStats } from "@/components/web/fundraiser/live-fundraiser-stats";
import { PayoutVerificationNotice } from "@/components/web/fundraiser/payout-verification-notice";
import { RecentDonations } from "@/components/web/fundraiser/recent-donations";
import { ReportFundraiser } from "@/components/web/fundraiser/report-fundraiser";
import { ShareFundraiser } from "@/components/web/fundraiser/share-fundraiser";
import { UnderReviewNotice } from "@/components/web/fundraiser/under-review-notice";
import { WithdrawNotice } from "@/components/web/fundraiser/withdraw-notice";
import {
  describeTimeLeft,
  formatEndDate,
  hasEnded,
} from "@gouplift/shared/fundraiser-dates";
import { shareDescription, shareMetadata } from "@/lib/share";
import { shareCardFigures, shareCardPath } from "@gouplift/shared/share-card";
import { canShareFundraiser } from "@gouplift/shared/share-links";
import { absoluteUrl } from "@/lib/seo";
import { fundraiserGraph } from "@/lib/structured-data";
import { UPDATE_POSTING_STATUSES } from "@gouplift/shared/updates";

interface PageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    donation?: string;
    source?: string;
    donate?: string;
  }>;
}

const STATUS_LABELS: Record<string, string> = {
  DRAFT: "Draft",
  PENDING_REVIEW: "Pending review",
  ACTIVE: "Active",
  PAUSED: "Paused",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  REJECTED: "Rejected",
  EXPIRED: "Expired",
};

function formatType(type: string) {
  return type
    .toLowerCase()
    .split("_")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function beneficiaryLine(fundraiser: {
  beneficiaryType: string;
  beneficiaryName?: string | null;
  organizationName?: string | null;
}) {
  switch (fundraiser.beneficiaryType) {
    case "ORGANIZATION":
      return fundraiser.organizationName
        ? `Raising funds for ${fundraiser.organizationName}`
        : "Raising funds for an organization";
    case "SOMEONE_ELSE":
      return fundraiser.beneficiaryName
        ? `Raising funds for ${fundraiser.beneficiaryName}`
        : "Raising funds for someone else";
    default:
      return "Raising funds for themselves";
  }
}

const loadFundraiser = cache(async (id: string) => {
  try {
    return await fetchQuery(api.fundraiser.getFundraiserById, {
      fundraiserId: id as Id<"fundraisers">,
    });
  } catch {
    return null;
  }
});

// The totals and the latest donations, as the first draw of the live parts of
// the page. A failure is not an error here: they then start from the totals on
// the fundraiser itself and fill in once the live connection is up.
const loadActivity = cache(async (id: string) => {
  try {
    return await fetchQuery(api.donationActivity.forFundraiser, {
      fundraiserId: id as Id<"fundraisers">,
    });
  } catch {
    return null;
  }
});

// The organization the fundraiser is run for, for the card that links to its
// page. A failure is not an error here: the page is just shown without the card.
const loadOrganization = cache(async (id: string) => {
  try {
    return await fetchQuery(api.fundraiser.getFundraiserOrganization, {
      fundraiserId: id as Id<"fundraisers">,
    });
  } catch {
    return null;
  }
});

// Whether the fundraiser is one that has been suspended, which the page says
// instead of acting as if it doesn't exist. Like loadFundraiser, a failure
// reads as "no".
const loadUnderReview = cache(async (id: string) => {
  try {
    return await fetchQuery(api.fundraiserReports.isUnderReview, {
      fundraiserId: id as Id<"fundraisers">,
    });
  } catch {
    return false;
  }
});

export async function generateMetadata({
  params,
}: PageProps): Promise<Metadata> {
  const { id } = await params;
  const fundraiser = await loadFundraiser(id);

  if (!fundraiser) {
    // A suspended fundraiser gives away nothing (no title, no photo) and is
    // kept out of search results while it is looked into.
    if (await loadUnderReview(id)) {
      return {
        title: "Fundraiser under review",
        robots: { index: false, follow: false },
      };
    }
    return { title: "Fundraiser not found" };
  }

  // The canonical address has no query string, so a link carrying
  // ?donation=... or ?source=... is still the same page to a search engine.
  // The picture is a card drawn for this fundraiser (its photo, title, total
  // and progress bar), not just its photo, which is whatever shape it was taken.
  const figures = shareCardFigures(fundraiser);
  return shareMetadata({
    path: `/fundraiser/${encodeURIComponent(fundraiser._id)}`,
    title: fundraiser.title,
    description: shareDescription(
      [fundraiser.tagline, fundraiser.story],
      "Support this fundraiser on GoUplift.",
    ),
    card: shareCardPath(fundraiser),
    imageAlt: `${fundraiser.title}: ${figures.headline} ${figures.caption}`,
  });
}

export default async function FundraiserPage({
  params,
  searchParams,
}: PageProps) {
  const { id } = await params;
  const { donation: donationId, source, donate } = await searchParams;
  // The page depends on the time of the request (has the end date passed?),
  // so it must never be prerendered or reused.
  await connection();
  const fundraiser = await loadFundraiser(id);

  if (!fundraiser) {
    if (await loadUnderReview(id)) {
      return (
        <div className="min-h-screen max-w-5xl mx-auto w-full pt-24 px-4 pb-16">
          {donationId && <DonationStatusBanner donationId={donationId} />}
          <UnderReviewNotice fundraiserId={id as Id<"fundraisers">} />
        </div>
      );
    }
    notFound();
  }

  const [loadedActivity, organization] = await Promise.all([
    loadActivity(id),
    loadOrganization(id),
  ]);
  const activity = loadedActivity ?? {
    amountRaised: fundraiser.amountRaised,
    goalAmount: fundraiser.goalAmount,
    donorCount: fundraiser.donorCount,
    recent: [],
  };
  // With the organization's card on the page, the card says who the money is
  // for, so the line of text doesn't say it again.
  const metaLine = [
    organization && fundraiser.beneficiaryType === "ORGANIZATION"
      ? null
      : beneficiaryLine(fundraiser),
    fundraiser.location,
  ]
    .filter(Boolean)
    .join(" · ");

  // The same address the link preview names as the page's own, with no query
  // string, so the preview WhatsApp shows is the one for this fundraiser.
  const shareUrl = absoluteUrl(
    `/fundraiser/${encodeURIComponent(fundraiser._id)}`,
  );
  const canShare = canShareFundraiser(fundraiser);

  // The hourly sweep marks a fundraiser EXPIRED, but donations stop at the
  // end date itself, so the page shows it as ended straight away.
  // A server component runs once per request, so reading the clock is fine.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();
  const status =
    fundraiser.status === "ACTIVE" && hasEnded(fundraiser.endDate, now)
      ? "EXPIRED"
      : fundraiser.status;
  const showStatusBadge = status !== "ACTIVE";
  const endNote =
    fundraiser.endDate === undefined
      ? null
      : status === "ACTIVE"
        ? `${describeTimeLeft(fundraiser.endDate, now)} · ends ${formatEndDate(fundraiser.endDate)}`
        : status === "EXPIRED"
          ? `Ended ${formatEndDate(fundraiser.endDate)}`
          : null;

  return (
    <div
      className={cn(
        "mx-auto min-h-screen w-full max-w-5xl px-4 pb-16",
        // The photo starts right under the header on a phone. A donation
        // banner goes above it, so that one keeps the room.
        donationId ? "pt-24" : "pt-18 sm:pt-24",
      )}
    >
      {/* For a fundraiser anyone can open: what the page says, nothing about
          the people involved. A private or suspended one gets none. */}
      {canShare && (
        <JsonLd
          data={fundraiserGraph({
            id: fundraiser._id,
            title: fundraiser.title,
            tagline: fundraiser.tagline,
            story: fundraiser.story,
            imageUrl: fundraiser.coverImageUrl,
            location: fundraiser.location,
            createdAt: fundraiser.createdAt,
            updatedAt: fundraiser.updatedAt,
            acceptingDonations:
              status === "ACTIVE" &&
              (fundraiser.startDate === undefined ||
                fundraiser.startDate <= now),
            recipient:
              organization && fundraiser.beneficiaryType === "ORGANIZATION"
                ? { slug: organization.slug, name: organization.name }
                : null,
          })}
        />
      )}
      {donationId && (
        <DonationStatusBanner
          donationId={donationId}
          share={
            canShare ? { title: fundraiser.title, url: shareUrl } : undefined
          }
        />
      )}
      <DonateProvider
        fundraiserId={fundraiser._id}
        // The embed widget links here with ?source=embed. This only labels the
        // donation; it grants nothing.
        source={source === "embed" ? "EMBED" : undefined}
        // The homepage's Donate button links here with ?donate=1. A fundraiser
        // that can't take donations just opens as a page.
        openOnArrival={donate === "1" && status === "ACTIVE"}
      >
        {/* grid-cols-1, not the implicit auto column: that one grows to fit its
            widest unbreakable content (a long link in an update, say), and the
            whole page then scrolls sideways on a phone. */}
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          <section className="space-y-6 lg:col-span-2">
            {/* Edge to edge on a phone, where a rounded photo inside the margins
                is the smallest it could be. */}
            <div className="relative -mx-4 aspect-video overflow-hidden bg-muted sm:mx-0 sm:rounded-xl">
              {fundraiser.coverImageUrl ? (
                <Image
                  src={fundraiser.coverImageUrl}
                  alt={fundraiser.title}
                  fill
                  sizes="(max-width: 1024px) 100vw, 66vw"
                  priority
                  className="object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                  No photo
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{formatType(fundraiser.type)}</Badge>
                {showStatusBadge && (
                  <Badge variant="outline">
                    {STATUS_LABELS[status] ?? status}
                  </Badge>
                )}
              </div>

              <PayoutVerificationNotice
                creatorId={fundraiser.creatorId}
                organizationId={fundraiser.organizationId}
              />

              <WithdrawNotice
                fundraiserId={fundraiser._id}
                creatorId={fundraiser.creatorId}
              />

              <div className="flex flex-wrap items-start justify-between gap-3">
                <h1 className="text-[1.75rem] leading-[1.15] font-bold tracking-tight sm:text-4xl">
                  {fundraiser.title}
                </h1>

                <EditFundraiserButton
                  fundraiserId={fundraiser._id}
                  creatorId={fundraiser.creatorId}
                />
              </div>

              {fundraiser.tagline && (
                <p className="text-base text-muted-foreground sm:text-lg">
                  {fundraiser.tagline}
                </p>
              )}

              {metaLine && (
                <p className="text-sm text-muted-foreground">{metaLine}</p>
              )}

              {/* The card these figures and Donate are in on a wide screen is
                below the whole story on a phone, so they are here too. */}
              <MobileDonateSummary disabled={status !== "ACTIVE"}>
                <LiveFundraiserStats
                  fundraiserId={fundraiser._id}
                  initial={activity}
                >
                  {endNote && (
                    <p className="text-sm text-muted-foreground">{endNote}</p>
                  )}
                </LiveFundraiserStats>
              </MobileDonateSummary>

              {organization && (
                <FundraiserOrganization
                  organization={organization}
                  label={
                    fundraiser.beneficiaryType === "ORGANIZATION"
                      ? "Raising funds for"
                      : "Organized by"
                  }
                />
              )}

              {/* On a phone the donate card is below the whole story, so the
                share row is here too. The desktop one is in the card. */}
              {canShare && (
                <ShareFundraiser
                  layout="inline"
                  title={fundraiser.title}
                  url={shareUrl}
                  className="pt-1 lg:hidden"
                />
              )}
            </div>

            <p className="whitespace-pre-wrap break-words text-base leading-relaxed">
              {fundraiser.story}
            </p>

            <FundraiserUpdates
              fundraiserId={fundraiser._id}
              creatorId={fundraiser.creatorId}
              canPost={UPDATE_POSTING_STATUSES.has(fundraiser.status)}
              hasDonors={fundraiser.donorCount > 0}
            />

            <FundraiserComments
              fundraiserId={fundraiser._id}
              creatorId={fundraiser.creatorId}
            />
          </section>

          <section className="lg:col-span-1">
            {/* Sticky as one piece, so the report link stays under the card. */}
            <div className="sticky top-20 space-y-3">
              <Card className="py-6">
                <CardContent className="space-y-4">
                  {/* On a phone these are up by the title instead. */}
                  <div className="hidden space-y-4 lg:block">
                    <LiveFundraiserStats
                      fundraiserId={fundraiser._id}
                      initial={activity}
                    >
                      {endNote && (
                        <p className="text-sm text-muted-foreground">
                          {endNote}
                        </p>
                      )}
                    </LiveFundraiserStats>

                    <DonateTrigger disabled={status !== "ACTIVE"} />
                  </div>

                  {canShare && (
                    <ShareFundraiser
                      title={fundraiser.title}
                      url={shareUrl}
                      className="lg:border-t lg:pt-4"
                    />
                  )}

                  <RecentDonations
                    fundraiserId={fundraiser._id}
                    initial={activity}
                  />
                </CardContent>
              </Card>

              <ReportFundraiser
                fundraiserId={fundraiser._id}
                creatorId={fundraiser.creatorId}
              />
            </div>
          </section>
        </div>

        {status === "ACTIVE" && (
          <MobileDonateBar fundraiserId={fundraiser._id} initial={activity} />
        )}
      </DonateProvider>

      <DonationPopup fundraiserId={fundraiser._id} ownDonationId={donationId} />
    </div>
  );
}
