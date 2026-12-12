import {
  formatMoney,
  type OrganizationTotals,
} from "@gouplift/shared/organization-stats";
import { cn } from "@/lib/utils";

/**
 * What all of the organization's fundraisers have raised between them, the
 * finished ones too, on the deep green band: the money (one line for each
 * currency, as shillings and dollars are never added together), how many
 * fundraisers it has had and how many gifts. Left out until there is a
 * fundraiser to count.
 *
 * `partial` is for an organization with more fundraisers than are counted: the
 * figures are then a floor, and say so with a plus.
 */
export function OrganizationStats({
  totals,
  partial = false,
}: {
  totals: OrganizationTotals;
  partial?: boolean;
}) {
  if (totals.fundraisers === 0) return null;

  const plus = partial ? "+" : "";

  // The money first: on a phone it has a row to itself, and the two counts
  // share the one below.
  const tiles = [
    {
      label: "Raised in total",
      value: totals.byCurrency.map(
        (total) => `${formatMoney(total.raised, total.currency)}${plus}`,
      ),
      className: "col-span-2 sm:col-span-1",
    },
    {
      label: totals.fundraisers === 1 ? "Fundraiser" : "Fundraisers",
      value: `${totals.fundraisers.toLocaleString("en-KE")}${plus}`,
    },
    {
      label: totals.donations === 1 ? "Donation" : "Donations",
      value: `${totals.donations.toLocaleString("en-KE")}${plus}`,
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
