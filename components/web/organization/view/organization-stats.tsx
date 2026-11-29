import { formatMoney, type OrganizationTotals } from "@/lib/organization-stats";
import { cn } from "@/lib/utils";

/**
 * What the organization's active fundraisers have raised between them, on the
 * deep green band: how many there are, the money (one line for each currency,
 * as shillings and dollars are never added together) and how many gifts. Left
 * out until there is a fundraiser to count.
 */
export function OrganizationStats({ totals }: { totals: OrganizationTotals }) {
  if (totals.fundraisers === 0) return null;

  // The money first: on a phone it has a row to itself, and the two counts
  // share the one below.
  const tiles = [
    {
      label: "Raised so far",
      value: totals.byCurrency.map((total) =>
        formatMoney(total.raised, total.currency),
      ),
      className: "col-span-2 sm:col-span-1",
    },
    {
      label:
        totals.fundraisers === 1 ? "Active fundraiser" : "Active fundraisers",
      value: totals.fundraisers.toLocaleString("en-KE"),
    },
    {
      label: totals.donations === 1 ? "Donation" : "Donations",
      value: totals.donations.toLocaleString("en-KE"),
    },
  ];

  return (
    <dl className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3">
      {tiles.map((tile) => (
        <div
          key={tile.label}
          // The number first, as it is read on screen; the label comes first in
          // the markup so a screen reader says what the number is.
          className={cn(
            "flex flex-col-reverse justify-end gap-1 rounded-2xl bg-white/10 p-4 ring-1 ring-white/15 sm:p-5",
            tile.className,
          )}
        >
          <dt className="text-sm text-white/75">{tile.label}</dt>
          <dd className="text-2xl font-semibold tabular-nums tracking-tight sm:text-3xl">
            {Array.isArray(tile.value)
              ? tile.value.map((line) => <div key={line}>{line}</div>)
              : tile.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
