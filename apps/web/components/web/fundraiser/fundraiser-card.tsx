import { Card, CardContent } from "@/components/ui/card";
import { MapPin } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { describeTimeLeft } from "@gouplift/shared/fundraiser-dates";

const currencyFormatter = new Intl.NumberFormat("en-KE", {
  style: "currency",
  currency: "KES",
  maximumFractionDigits: 0,
});

export interface FundraiserCardData {
  _id: string;
  title: string;
  goalAmount: number;
  amountRaised: number;
  donorCount: number;
  location?: string;
  coverImageUrl: string | null;
  endDate?: number;
}

export function FundraiserCard({
  fundraiser,
  now,
}: {
  fundraiser: FundraiserCardData;
  /** When given, and the fundraiser has an end date, the card says how long is left. */
  now?: number;
}) {
  const progress =
    fundraiser.goalAmount > 0
      ? Math.min(
          100,
          Math.round((fundraiser.amountRaised / fundraiser.goalAmount) * 100),
        )
      : 0;

  return (
    <Link href={`/fundraiser/${fundraiser._id}`} className="group block h-full">
      <Card className="h-full gap-0 overflow-hidden p-0 transition-shadow group-hover:shadow-md">
        <div className="relative aspect-video w-full overflow-hidden bg-muted">
          {fundraiser.coverImageUrl ? (
            <Image
              src={fundraiser.coverImageUrl}
              alt={fundraiser.title}
              fill
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
              className="object-cover"
            />
          ) : (
            <div className="flex h-full items-center justify-center bg-gradient-to-br from-muted to-muted-foreground/10 text-sm text-muted-foreground">
              No photo
            </div>
          )}
        </div>

        <CardContent className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
          <div className="space-y-1">
            {/* Two lines so a long title is readable on a phone, not cut at one. */}
            <h3 className="line-clamp-2 text-base font-semibold leading-snug sm:text-lg">
              {fundraiser.title}
            </h3>
            {fundraiser.location && (
              <p className="flex items-center gap-1 text-sm text-muted-foreground">
                <MapPin className="size-3.5 shrink-0" aria-hidden />
                <span className="truncate">{fundraiser.location}</span>
              </p>
            )}
          </div>

          <div className="mt-auto space-y-2">
            <p className="text-sm text-muted-foreground">
              <span className="text-base font-semibold tabular-nums text-primary">
                {currencyFormatter.format(fundraiser.amountRaised)}
              </span>{" "}
              raised of {currencyFormatter.format(fundraiser.goalAmount)}
            </p>
            {/* The fill is the only thing that says how far along it is, so
                it needs enough contrast against the track. */}
            <div className="h-2 w-full overflow-hidden rounded-full bg-primary/10">
              <div
                className="h-full rounded-full bg-primary transition-[width]"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="flex items-baseline justify-between gap-3 text-sm text-muted-foreground">
              <span>
                {progress}% funded · {fundraiser.donorCount}{" "}
                {fundraiser.donorCount === 1 ? "donation" : "donations"}
              </span>
              {now !== undefined && fundraiser.endDate !== undefined && (
                <span className="shrink-0">
                  {describeTimeLeft(fundraiser.endDate, now)}
                </span>
              )}
            </p>
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
