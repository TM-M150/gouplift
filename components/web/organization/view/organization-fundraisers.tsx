import Link from "next/link";
import { HandHeart } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { IconChip } from "@/components/web/profile/card-heading";
import { FundraiserTile, type FundraiserTileData } from "./fundraiser-tile";

/**
 * The organization's active fundraisers as white tiles on the pale green page,
 * or a plain note when it has none running: an empty page tells the visitor
 * what to do next.
 */
export function OrganizationFundraisers({
  name,
  fundraisers,
}: {
  name: string;
  fundraisers: ReadonlyArray<FundraiserTileData>;
}) {
  return (
    <section aria-labelledby="organization-fundraisers" className="space-y-6">
      <div className="space-y-1">
        <h2
          id="organization-fundraisers"
          className="text-2xl font-semibold tracking-tight text-primary sm:text-3xl"
        >
          Active fundraisers
        </h2>
        <p className="text-primary/70">
          {fundraisers.length === 0
            ? `${name} has no fundraiser running right now.`
            : `Causes ${name} is raising money for right now.`}
        </p>
      </div>

      {fundraisers.length === 0 ? (
        <Card className="ring-primary/10">
          <CardContent className="flex flex-col items-start gap-4 sm:flex-row sm:items-center">
            <IconChip icon={HandHeart} />
            <p className="flex-1 text-primary/80">
              Check back soon, or look at what else people are raising money
              for.
            </p>
            <Link
              href="/fundraisers"
              className="inline-flex h-11 items-center justify-center rounded-full border border-primary/25 px-6 text-sm font-semibold text-primary transition-colors hover:bg-mint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              Browse fundraisers
            </Link>
          </CardContent>
        </Card>
      ) : (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {fundraisers.map((fundraiser) => (
            <li key={fundraiser._id}>
              <FundraiserTile fundraiser={fundraiser} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
