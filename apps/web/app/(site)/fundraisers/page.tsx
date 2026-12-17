import { api } from "@gouplift/backend/api";
import { fetchQuery } from "convex/nextjs";
import type { FunctionReturnType } from "convex/server";
import { Skeleton } from "@/components/ui/skeleton";
import { Suspense } from "react";
import type { Metadata } from "next";
import { JsonLd } from "@/components/web/json-ld";
import { breadcrumbsGraph } from "@/lib/structured-data";
import { FundraiserSearch } from "@/components/web/fundraiser/fundraiser-search";
import { BrowseFundraisers } from "@/components/web/fundraiser/browse-fundraisers";
import { FundraiserCard } from "@/components/web/fundraiser/fundraiser-card";
import {
  formatFundraiserType,
  fundraiserTypeAnchor,
} from "@gouplift/shared/fundraiser-type";

export const dynamic = "force-static";
export const revalidate = 30;

export const metadata: Metadata = {
  title: "Browse Fundraisers",
  description: "Explore fundraisers by category.",
};

export default function FundraisersPage() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-24 py-12">
      <JsonLd
        data={breadcrumbsGraph({ name: "Fundraisers", path: "/fundraisers" })}
      />
      <div className="pb-8">
        <h1 className="text-4xl font-bold tracking-tight">
          Browse Fundraisers
        </h1>
        <p className="pt-2 text-lg text-muted-foreground">
          Explore fundraisers by category, or search by name.
        </p>
      </div>

      <FundraiserSearch>
        <Suspense fallback={<GroupedSkeleton />}>
          <FundraiserBrowser />
        </Suspense>
      </FundraiserSearch>
    </div>
  );
}

type Groups = FunctionReturnType<typeof api.fundraiser.listFundraisersByType>;

async function FundraiserBrowser() {
  const groups = await fetchQuery(api.fundraiser.listFundraisersByType, {});

  if (groups.length === 0) {
    return (
      <p className="py-16 text-center text-muted-foreground">
        No fundraisers yet — check back soon.
      </p>
    );
  }

  // The chips are the categories that have a section below, in its order.
  return (
    <BrowseFundraisers
      categories={groups.map((group) => group.type)}
      grouped={<FundraiserGroups groups={groups} />}
    />
  );
}

function FundraiserGroups({ groups }: { groups: Groups }) {
  return (
    <div className="space-y-12">
      {groups.map((group) => (
        <section
          key={group.type}
          id={fundraiserTypeAnchor(group.type)}
          className="scroll-mt-24"
        >
          <h2 className="mb-4 text-2xl font-semibold">
            {formatFundraiserType(group.type)}
          </h2>
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {group.fundraisers.map((fundraiser) => (
              <FundraiserCard key={fundraiser._id} fundraiser={fundraiser} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function GroupedSkeleton() {
  return (
    <div className="space-y-12">
      {[...Array(3)].map((_, groupIndex) => (
        <div key={groupIndex}>
          <Skeleton className="mb-4 h-8 w-48" />
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[...Array(3)].map((_, cardIndex) => (
              <div className="space-y-3" key={cardIndex}>
                <Skeleton className="aspect-video w-full rounded-xl" />
                <div className="space-y-2 px-1">
                  <Skeleton className="h-6 w-3/4" />
                  <Skeleton className="h-4 w-1/3" />
                  <Skeleton className="h-2 w-full rounded-full" />
                  <Skeleton className="h-4 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
