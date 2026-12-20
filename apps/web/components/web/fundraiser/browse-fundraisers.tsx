"use client";

import * as React from "react";
import { useQuery } from "convex/react";
import { api } from "@gouplift/backend/api";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  BROWSE_PAGE_SIZE,
  DEFAULT_FUNDRAISER_SORT,
  FUNDRAISER_SORT_LABELS,
  FUNDRAISER_SORTS,
  type FundraiserSort,
} from "@gouplift/shared/fundraiser-browse";
import { formatFundraiserType } from "@gouplift/shared/fundraiser-type";
import { cn } from "@/lib/utils";
import { FundraiserCard } from "./fundraiser-card";

const FIVE_MINUTES = 5 * 60 * 1000;

const SORT_CHOICES = FUNDRAISER_SORTS.map((value) => ({
  value,
  label: FUNDRAISER_SORT_LABELS[value],
}));

/**
 * Category chips and a sort menu for /fundraisers. With nothing picked it
 * shows `grouped`, the page's sections by category, drawn on the server. Pick
 * a category or a sort and it swaps in one list of everything that matches.
 */
export function BrowseFundraisers({
  categories,
  grouped,
}: {
  /** Categories that have a fundraiser right now, in the order to show them. */
  categories: string[];
  grouped: React.ReactNode;
}) {
  const [category, setCategory] = React.useState<string | null>(null);
  const [sort, setSort] = React.useState<FundraiserSort>(
    DEFAULT_FUNDRAISER_SORT,
  );
  const picked = category !== null || sort !== DEFAULT_FUNDRAISER_SORT;

  return (
    <div>
      <div className="mb-8 space-y-4">
        {/* One row that scrolls sideways on a phone, so thirteen categories
            don't push the fundraisers off the screen. */}
        <div
          role="group"
          aria-label="Filter by category"
          className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
        >
          <CategoryChip
            selected={category === null}
            onClick={() => setCategory(null)}
          >
            All
          </CategoryChip>
          {categories.map((type) => (
            <CategoryChip
              key={type}
              selected={category === type}
              onClick={() => setCategory(type)}
            >
              {formatFundraiserType(type)}
            </CategoryChip>
          ))}
        </div>

        <div className="flex items-center justify-end gap-2">
          <Label
            htmlFor="browse-sort"
            className="text-sm text-muted-foreground"
          >
            Sort by
          </Label>
          <Select
            items={SORT_CHOICES}
            value={sort}
            onValueChange={(value) => {
              if (value !== null) setSort(value);
            }}
          >
            <SelectTrigger id="browse-sort" className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false} align="end">
              {SORT_CHOICES.map((choice) => (
                <SelectItem key={choice.value} value={choice.value}>
                  {choice.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {picked ? (
        <PickedList
          // A new pick starts a new list: back to the first dozen.
          key={`${category ?? "all"}:${sort}`}
          category={category}
          sort={sort}
          onReset={() => {
            setCategory(null);
            setSort(DEFAULT_FUNDRAISER_SORT);
          }}
        />
      ) : (
        grouped
      )}
    </div>
  );
}

function CategoryChip({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      variant={selected ? "default" : "outline"}
      size="sm"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "h-9 shrink-0 rounded-full px-4 pointer-coarse:h-11",
        !selected &&
          "border-primary/20 bg-white text-primary hover:bg-mint hover:text-primary",
      )}
    >
      {children}
    </Button>
  );
}

function PickedList({
  category,
  sort,
  onReset,
}: {
  category: string | null;
  sort: FundraiserSort;
  onReset: () => void;
}) {
  // Rounded so the query's arguments, and so its result, hold steady.
  const [now] = React.useState(
    () => Math.floor(Date.now() / FIVE_MINUTES) * FIVE_MINUTES,
  );
  const result = useQuery(api.fundraiser.browseFundraisers, {
    type: category ?? undefined,
    sort,
    now,
  });

  const [visible, setVisible] = React.useState(BROWSE_PAGE_SIZE);
  const grid = React.useRef<HTMLDivElement>(null);
  // Where the cards revealed by "Show more" begin, so focus can follow them.
  const focusFrom = React.useRef<number | null>(null);
  React.useEffect(() => {
    if (focusFrom.current === null) return;
    grid.current?.querySelectorAll("a")[focusFrom.current]?.focus();
    focusFrom.current = null;
  }, [visible]);

  const name =
    category === null ? "All fundraisers" : formatFundraiserType(category);

  if (result === undefined) {
    return (
      <div aria-busy="true">
        <h2 className="mb-4 text-2xl font-semibold">{name}</h2>
        <ListSkeleton />
      </div>
    );
  }

  if (result.fundraisers.length === 0) {
    return (
      <div className="py-16 text-center">
        <h2 className="text-xl font-semibold">{name}</h2>
        <p className="mt-2 text-muted-foreground">
          There are no active fundraisers here right now.
        </p>
        <Button variant="outline" className="mt-6" onClick={onReset}>
          Show all fundraisers
        </Button>
      </div>
    );
  }

  const { fundraisers, hasMore } = result;
  const shown = fundraisers.slice(0, visible);
  const count = `${fundraisers.length}${hasMore ? "+" : ""}`;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-baseline gap-x-3">
        <h2 className="text-2xl font-semibold">{name}</h2>
        <p role="status" className="text-sm text-muted-foreground">
          {count}{" "}
          {fundraisers.length === 1 && !hasMore ? "fundraiser" : "fundraisers"}
        </p>
      </div>

      <div ref={grid} className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((fundraiser) => (
          <FundraiserCard
            key={fundraiser._id}
            fundraiser={fundraiser}
            now={now}
          />
        ))}
      </div>

      {visible < fundraisers.length ? (
        <div className="mt-8 flex justify-center">
          <Button
            variant="outline"
            onClick={() => {
              focusFrom.current = shown.length;
              setVisible(visible + BROWSE_PAGE_SIZE);
            }}
          >
            Show more
          </Button>
        </div>
      ) : hasMore ? (
        <p className="mt-8 text-center text-sm text-muted-foreground">
          That&apos;s the first {fundraisers.length}. Pick a category, or search
          by name, to narrow it down.
        </p>
      ) : null}
    </div>
  );
}

function ListSkeleton() {
  return (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {[...Array(6)].map((_, i) => (
        <div className="space-y-3" key={i}>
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
  );
}
