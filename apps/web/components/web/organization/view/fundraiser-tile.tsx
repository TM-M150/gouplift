import Image from "next/image";
import Link from "next/link";
import { Heart, MapPin } from "lucide-react";
import Logo from "@/components/icons/logo";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  formatMonthYear,
  formatMoney,
  progressPercent,
} from "@gouplift/shared/organization-stats";
import { canOptimizeImage } from "@/lib/share";
import { shareCardKind } from "@gouplift/shared/share-card";

export type FundraiserTileData = {
  _id: string;
  title: string;
  tagline: string | null;
  storySnippet: string;
  type: string;
  currency: string;
  goalAmount: number;
  amountRaised: number;
  donorCount: number;
  location: string | null;
  coverImageUrl: string | null;
  /**
   * When it stopped taking donations, for a fundraiser that has finished. Left
   * out for one that is running: it gets a Donate button; a finished one says
   * when it ended instead.
   */
  endedAt?: number;
};

/**
 * One of an organization's fundraisers: its photo, what it is for, how far
 * along it is and a way in. The whole tile is the link (it sits on the title,
 * so a screen reader hears one link, not a paragraph).
 */
export function FundraiserTile({
  fundraiser,
}: {
  fundraiser: FundraiserTileData;
}) {
  const progress = progressPercent(
    fundraiser.amountRaised,
    fundraiser.goalAmount,
  );
  const funded =
    fundraiser.goalAmount > 0
      ? Math.round((fundraiser.amountRaised / fundraiser.goalAmount) * 100)
      : 0;
  const summary = fundraiser.tagline || fundraiser.storySnippet;

  return (
    <Card className="group/tile relative h-full gap-0 p-0 ring-primary/10 transition-shadow hover:shadow-lg has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-primary">
      <div className="relative aspect-video bg-mint">
        {fundraiser.coverImageUrl ? (
          <Image
            src={fundraiser.coverImageUrl}
            alt=""
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            unoptimized={!canOptimizeImage(fundraiser.coverImageUrl)}
            className="object-cover"
          />
        ) : (
          <div className="flex h-full items-center justify-center">
            <Logo size={56} />
          </div>
        )}
        <Badge className="absolute left-3 top-3 h-6 border-0 bg-white/95 px-2.5 text-primary shadow-sm">
          {shareCardKind({ type: fundraiser.type })}
        </Badge>
      </div>

      <CardContent className="flex flex-1 flex-col gap-4 p-5">
        <div className="space-y-1.5">
          <h3 className="line-clamp-2 text-lg font-semibold leading-snug tracking-tight text-primary">
            <Link
              href={`/fundraiser/${fundraiser._id}`}
              className="outline-none after:absolute after:inset-0 after:content-['']"
            >
              {fundraiser.title}
            </Link>
          </h3>
          {fundraiser.location && (
            <p className="flex items-center gap-1.5 text-sm text-primary/70">
              <MapPin className="size-3.5 shrink-0" aria-hidden />
              <span className="min-w-0 truncate">{fundraiser.location}</span>
            </p>
          )}
          {summary && (
            <p className="line-clamp-2 text-sm leading-relaxed text-primary/70">
              {summary}
            </p>
          )}
        </div>

        <div className="mt-auto space-y-2">
          <div
            role="progressbar"
            aria-label={`Progress toward the goal for ${fundraiser.title}`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="h-2.5 w-full overflow-hidden rounded-full bg-mint ring-1 ring-primary/10"
          >
            <div
              className="h-full origin-left rounded-full bg-primary motion-safe:animate-grow-x"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="flex items-baseline justify-between gap-2 text-sm">
            <span className="font-semibold tabular-nums text-primary">
              {formatMoney(fundraiser.amountRaised, fundraiser.currency)}
            </span>
            <span className="text-primary/70">
              of {formatMoney(fundraiser.goalAmount, fundraiser.currency)}
            </span>
          </div>
          <p className="text-sm text-primary/70">
            {funded.toLocaleString("en-KE")}% funded ·{" "}
            {fundraiser.donorCount.toLocaleString("en-KE")}{" "}
            {fundraiser.donorCount === 1 ? "donation" : "donations"}
          </p>
        </div>

        {fundraiser.endedAt === undefined ? (
          <span
            aria-hidden
            className="inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground transition-colors group-hover/tile:bg-primary/85"
          >
            <Heart className="size-4 fill-current" />
            Donate
          </span>
        ) : (
          <p className="inline-flex h-11 items-center justify-center rounded-full border border-primary/20 bg-mint px-6 text-sm font-semibold text-primary">
            Ended {formatMonthYear(fundraiser.endedAt)}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
