import { BadgeCheck, CalendarDays, Globe } from "lucide-react";
import { ShareFundraiser } from "@/components/web/fundraiser/share-fundraiser";
import {
  formatMonthYear,
  type OrganizationTotals,
} from "@gouplift/shared/organization-stats";
import { canOptimizeImage } from "@/lib/share";
import { cn } from "@/lib/utils";
import { OrganizationLogo } from "@/components/web/organization/organization-logo";
import { MemberLinks } from "./member-links";
import { HeroMedia } from "./hero-media";
import { OrganizationStats } from "./organization-stats";

// Longer than this, the name is set smaller.
const LONG_NAME = 40;

/** "wemacentre.org" for "https://www.wemacentre.org/about": what a link says. */
function websiteLabel(website: string): string {
  try {
    return new URL(website).hostname.replace(/^www\./, "");
  } catch {
    return website;
  }
}

/**
 * Who the organization is, on the deep green band at the top of its page: its
 * banner if it has one, its logo, name, whether GoUplift has verified it and
 * where to share it, then what its fundraisers have raised. White and the
 * bright green carry the text here; the bright green is never text on white.
 */
export function OrganizationHeader({
  organization,
  totals,
  partial = false,
  url,
}: {
  organization: {
    _id: string;
    slug: string;
    name: string;
    isVerified: boolean;
    logoUrl: string | null;
    website: string | null;
    heroImageUrl: string | null;
    heroVideoUrl: string | null;
    /** When it joined GoUplift. */
    createdAt: number;
  };
  totals: OrganizationTotals;
  /** The totals are a floor: it has more fundraisers than were counted. */
  partial?: boolean;
  /** The page's own address, for the share buttons. */
  url: string;
}) {
  const { name, isVerified, logoUrl, website, heroImageUrl, heroVideoUrl } =
    organization;
  const hasMedia = Boolean(heroImageUrl || heroVideoUrl);

  return (
    <header className="bg-primary px-4 pb-10 pt-28 text-primary-foreground sm:px-6 sm:pb-14 sm:pt-32">
      <div className="mx-auto max-w-6xl">
        {hasMedia && (
          <div className="relative mb-8 aspect-video overflow-hidden rounded-3xl bg-white/10 ring-1 ring-white/15 sm:aspect-[3/1] lg:aspect-[7/2]">
            <HeroMedia
              videoUrl={heroVideoUrl}
              imageUrl={heroImageUrl}
              // From a host the image optimizer isn't set up for: shown as it
              // is, not an error.
              imageUnoptimized={
                heroImageUrl ? !canOptimizeImage(heroImageUrl) : false
              }
            />
          </div>
        )}

        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
            <div className="relative flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white ring-1 ring-white/20 sm:size-28 sm:rounded-3xl">
              <OrganizationLogo
                name={name}
                logoUrl={logoUrl}
                sizes="112px"
                className="p-2"
                fallbackClassName="bg-secondary text-3xl text-primary sm:text-4xl"
              />
            </div>

            <div className="min-w-0 space-y-3">
              <h1
                className={cn(
                  "text-balance break-words font-semibold tracking-tight",
                  // A long name is set a size smaller, so it takes fewer lines.
                  name.length > LONG_NAME
                    ? "text-2xl sm:text-4xl"
                    : "text-3xl sm:text-5xl",
                )}
              >
                {name}
              </h1>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {isVerified ? (
                  <span className="inline-flex h-7 items-center gap-1.5 rounded-full bg-secondary px-3 text-sm font-semibold text-primary">
                    <BadgeCheck className="size-4" aria-hidden />
                    Verified
                  </span>
                ) : (
                  <span className="inline-flex h-7 items-center rounded-full bg-white/10 px-3 text-sm font-medium ring-1 ring-white/25">
                    Not yet verified
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5 text-sm text-white/85">
                  <CalendarDays className="size-4" aria-hidden />
                  <span>
                    On GoUplift since{" "}
                    <time
                      dateTime={new Date(organization.createdAt).toISOString()}
                    >
                      {formatMonthYear(organization.createdAt)}
                    </time>
                  </span>
                </span>
                {website && (
                  <a
                    href={website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-sm text-sm text-white/85 underline-offset-4 hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  >
                    <Globe className="size-4" aria-hidden />
                    {websiteLabel(website)}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                )}
                <MemberLinks
                  organizationId={organization._id}
                  slug={organization.slug}
                />
              </div>
            </div>
          </div>

          <ShareFundraiser
            title={name}
            url={url}
            layout="inline"
            // The Copy link button is white: its words take the deep green, not
            // the band's white.
            className="w-full text-primary lg:w-auto lg:shrink-0 lg:flex-nowrap"
          />
        </div>

        <OrganizationStats totals={totals} partial={partial} />
      </div>
    </header>
  );
}
