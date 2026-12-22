import { api } from "@gouplift/backend/api";
import { fetchQuery } from "convex/nextjs";
import type { FunctionReturnType } from "convex/server";
import { Skeleton } from "@/components/ui/skeleton";
import { FundraiserCardSkeleton } from "@/components/web/fundraiser/fundraiser-card-skeleton";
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
    <div className="mx-auto max-w-6xl px-4 pt-24 pb-12 sm:px-6 sm:pb-16">
      <JsonLd
        data={breadcrumbsGraph({ name: "Fundraisers", path: "/fundraisers" })}
      />
      <div className="pb-6 sm:pb-8">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
          Browse Fundraisers
        </h1>
        <p className="pt-2 text-base text-muted-foreground sm:text-lg">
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
    <div className="space-y-10 sm:space-y-12">
      {groups.map((group) => (
        <section
          key={group.type}
          id={fundraiserTypeAnchor(group.type)}
          className="scroll-mt-24"
        >
          <h2 className="mb-4 text-xl font-semibold sm:text-2xl">
            {formatFundraiserType(group.type)}
          </h2>
          <div className="grid gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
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
    <div className="space-y-10 sm:space-y-12">
      {[...Array(3)].map((_, groupIndex) => (
        <div key={groupIndex}>
          <Skeleton className="mb-4 h-7 w-48 sm:h-8" />
          <div className="grid gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
            {[...Array(3)].map((_, cardIndex) => (
              <FundraiserCardSkeleton key={cardIndex} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
