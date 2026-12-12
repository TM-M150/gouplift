import { FundraiserTile, type FundraiserTileData } from "./fundraiser-tile";

/**
 * What the organization has raised money for before, newest first, as the same
 * white tiles as the running ones but with when each ended where the Donate
 * button would be. Left out when it has none: an organization that is new
 * simply has no history to show.
 *
 * `total` is how many have ended in all, for when only the latest are listed.
 */
export function OrganizationPastFundraisers({
  name,
  fundraisers,
  total,
}: {
  name: string;
  fundraisers: ReadonlyArray<FundraiserTileData & { endedAt: number }>;
  total: number;
}) {
  if (fundraisers.length === 0) return null;

  return (
    <section
      aria-labelledby="organization-past-fundraisers"
      className="space-y-6"
    >
      <div className="space-y-1">
        <h2
          id="organization-past-fundraisers"
          className="text-2xl font-semibold tracking-tight text-primary sm:text-3xl"
        >
          Past fundraisers
        </h2>
        <p className="text-primary/70">
          {total > fundraisers.length
            ? `Showing the ${fundraisers.length} most recent of ${total.toLocaleString("en-KE")} fundraisers that have ended.`
            : `What ${name} has raised money for before.`}
        </p>
      </div>

      <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {fundraisers.map((fundraiser) => (
          <li key={fundraiser._id}>
            <FundraiserTile fundraiser={fundraiser} />
          </li>
        ))}
      </ul>
    </section>
  );
}
