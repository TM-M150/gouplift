import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import {
  formatFundraiserType,
  fundraiserTypeAnchor,
} from "@gouplift/shared/fundraiser-type";
import { cn } from "@/lib/utils";

const MAX_CHIPS = 8;

export interface CategoryCount {
  type: string;
  count: number;
}

/**
 * Links into the category sections on /fundraisers. Only categories that
 * currently have an active public fundraiser are passed in, so every chip
 * lands on a section that exists.
 */
export function CategoryChips({ categories }: { categories: CategoryCount[] }) {
  if (categories.length === 0) return null;

  return (
    <nav aria-label="Browse fundraisers by category">
      <ul className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
        {categories.slice(0, MAX_CHIPS).map((category) => (
          <li key={category.type} className="shrink-0">
            <Link
              href={`/fundraisers#${fundraiserTypeAnchor(category.type)}`}
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-9 rounded-full border-primary/20 bg-white px-4 text-primary hover:bg-mint hover:text-primary pointer-coarse:h-11",
              )}
            >
              {formatFundraiserType(category.type)}
              <span className="text-primary/70">{category.count}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
