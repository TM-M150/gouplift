import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import { fetchQuery } from "convex/nextjs";
import { api } from "@/convex/_generated/api";
import { JsonLd } from "@/components/web/json-ld";
import { breadcrumbsGraph } from "@/lib/structured-data";
import { OrganizationSearch } from "@/components/web/organization/organization-search";
import {
  OrganizationCard,
  OrganizationCardSkeleton,
} from "@/components/web/organization/organization-card";

export const dynamic = "force-static";
export const revalidate = 30;

export const metadata: Metadata = {
  title: "Browse Organizations",
  description: "Discover organizations raising funds on GoUplift.",
};

/**
 * The same colours as the homepage and the profile: a deep green band for the
 * title, then a light green page with white cards.
 *
 * The root layout supplies the page's <main>, so this is a plain div.
 */
export default function OrganizationsPage() {
  return (
    <div className="min-h-screen w-full bg-mint">
      <JsonLd
        data={breadcrumbsGraph({
          name: "Organizations",
          path: "/organizations",
        })}
      />
      <div className="bg-primary px-4 pb-10 pt-28 text-primary-foreground sm:px-6 sm:pb-12 sm:pt-32">
        <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-6">
          <div>
            <h1 className="text-4xl font-semibold tracking-tight sm:text-5xl">
              Organizations
            </h1>
            <p className="mt-3 max-w-xl text-pretty text-lg text-white/75">
              Find the groups and nonprofits behind the fundraisers.
            </p>
          </div>
          <Link
            href="/organizations/new"
            className="inline-flex h-11 items-center justify-center rounded-full bg-secondary px-6 text-sm font-semibold text-primary transition-colors hover:bg-secondary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Create an organization
          </Link>
        </div>
      </div>

      <div className="px-4 py-8 sm:px-6 sm:py-12">
        <div className="mx-auto max-w-6xl">
          <OrganizationSearch>
            <Suspense fallback={<ListSkeleton />}>
              <OrganizationList />
            </Suspense>
          </OrganizationSearch>
        </div>
      </div>
    </div>
  );
}

async function OrganizationList() {
  const organizations = await fetchQuery(
    api.organizations.listOrganizations,
    {},
  );

  if (organizations.length === 0) {
    return (
      <p className="py-16 text-center text-primary/70">
        No organizations yet — check back soon.
      </p>
    );
  }

  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {organizations.map((organization) => (
        <OrganizationCard key={organization._id} organization={organization} />
      ))}
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {[...Array(6)].map((_, i) => (
        <OrganizationCardSkeleton key={i} />
      ))}
    </div>
  );
}
