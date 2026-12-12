import Link from "next/link";
import { BadgeCheck, ChevronRight } from "lucide-react";
import { OrganizationLogo } from "@/components/web/organization/organization-logo";

/**
 * The organization a fundraiser is run for, with its logo and whether GoUplift
 * has verified it, as a link to the organization's own page. This is how a
 * donor gets from one fundraiser to the proof behind it.
 */
export function FundraiserOrganization({
  organization,
  label,
}: {
  organization: {
    slug: string;
    name: string;
    isVerified: boolean;
    logoUrl: string | null;
  };
  /** What the fundraiser is to the organization: "Raising funds for", say. */
  label: string;
}) {
  return (
    <Link
      href={`/organizations/${encodeURIComponent(organization.slug)}`}
      className="group flex items-center gap-4 rounded-2xl bg-mint p-4 ring-1 ring-primary/10 transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <div className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-white ring-1 ring-primary/10">
        <OrganizationLogo
          name={organization.name}
          logoUrl={organization.logoUrl}
          sizes="56px"
          className="p-1.5"
          fallbackClassName="bg-primary text-xl text-secondary"
        />
      </div>

      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-sm text-primary/70">{label}</p>
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold text-primary">
          <span className="break-words">{organization.name}</span>
          {organization.isVerified ? (
            <span className="inline-flex h-6 items-center gap-1 rounded-full bg-secondary px-2.5 text-xs font-semibold text-primary">
              <BadgeCheck className="size-3.5" aria-hidden />
              Verified
            </span>
          ) : (
            <span className="inline-flex h-6 items-center rounded-full bg-white px-2.5 text-xs font-medium text-primary/80 ring-1 ring-primary/20">
              Not yet verified
            </span>
          )}
        </p>
      </div>

      <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-primary">
        <span className="sr-only sm:not-sr-only">View organization</span>
        <ChevronRight
          className="size-5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
          aria-hidden
        />
      </span>
    </Link>
  );
}
