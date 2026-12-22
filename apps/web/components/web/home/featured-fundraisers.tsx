import {
  FundraiserCard,
  type FundraiserCardData,
} from "@/components/web/fundraiser/fundraiser-card";

/** Renders nothing when there is nothing real to show. */
export function FeaturedFundraisers({
  fundraisers,
}: {
  fundraisers: FundraiserCardData[];
}) {
  if (fundraisers.length === 0) return null;

  return (
    <div className="grid gap-5 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
      {fundraisers.map((fundraiser) => (
        <div key={fundraiser._id} className="max-sm:nth-[n+5]:hidden">
          <FundraiserCard fundraiser={fundraiser} />
        </div>
      ))}
    </div>
  );
}
