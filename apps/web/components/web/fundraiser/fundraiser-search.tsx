"use client";

import * as React from "react";
import { useQuery } from "convex/react";
import { api } from "@gouplift/backend/api";
import { Input } from "@/components/ui/input";
import { FundraiserCard } from "./fundraiser-card";
import { FundraiserCardSkeleton } from "./fundraiser-card-skeleton";

export function FundraiserSearch({ children }: { children: React.ReactNode }) {
  const [searchTerm, setSearchTerm] = React.useState("");
  const trimmed = searchTerm.trim();

  const results = useQuery(
    api.fundraiser.searchFundraisers,
    trimmed ? { searchTerm: trimmed } : "skip",
  );

  return (
    <div>
      <Input
        type="search"
        placeholder="Search fundraisers…"
        value={searchTerm}
        onChange={(event) => setSearchTerm(event.target.value)}
        className="mb-5 max-w-md sm:mb-8"
      />

      {trimmed ? (
        results === undefined ? (
          <SearchResultsSkeleton />
        ) : results.length === 0 ? (
          <p className="py-16 text-center text-muted-foreground">
            No fundraisers match &quot;{trimmed}&quot;.
          </p>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
            {results.map((fundraiser) => (
              <FundraiserCard key={fundraiser._id} fundraiser={fundraiser} />
            ))}
          </div>
        )
      ) : (
        children
      )}
    </div>
  );
}

function SearchResultsSkeleton() {
  return (
    <div className="grid gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
      {[...Array(3)].map((_, i) => (
        <FundraiserCardSkeleton key={i} />
      ))}
    </div>
  );
}
