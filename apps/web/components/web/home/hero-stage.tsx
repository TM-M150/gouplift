import Image from "next/image";
import Link from "next/link";

import Logo from "@/components/icons/logo";
import type { FundraiserCardData } from "@/components/web/fundraiser/fundraiser-card";
import { SpotlightActions } from "@/components/web/home/spotlight-actions";
import { SpotlightCarousel } from "@/components/web/home/spotlight-carousel";
import { AMOUNT_PRESETS_KES } from "@gouplift/shared/donation-amounts";
import { absoluteUrl } from "@/lib/seo";
import { cn } from "@/lib/utils";

const kes = new Intl.NumberFormat("en-KE", {
  style: "currency",
  currency: "KES",
  maximumFractionDigits: 0,
});

const CARD =
  "overflow-hidden rounded-3xl bg-white text-primary shadow-2xl shadow-black/30";

// What the donation form offers, in KES through SasaPay.
const PAY_WITH = ["M-Pesa", "Airtel Money", "SasaPay", "Card"];
const SELECTED_PRESET = AMOUNT_PRESETS_KES[1];

/**
 * One real, live fundraiser: what a GoUplift page is actually like. The photo
 * and the title lead to its page; Donate and Share are under the figures.
 */
function Slide({
  fundraiser,
  priority,
}: {
  fundraiser: FundraiserCardData;
  priority: boolean;
}) {
  const progress =
    fundraiser.goalAmount > 0
      ? Math.min(
          100,
          Math.round((fundraiser.amountRaised / fundraiser.goalAmount) * 100),
        )
      : 0;
  const path = `/fundraiser/${encodeURIComponent(fundraiser._id)}`;

  return (
    <article
      aria-label={`Featured fundraiser: ${fundraiser.title}`}
      className="flex h-full flex-col"
    >
      {/* The title is the link a keyboard or screen reader uses; this is the
          same one for a finger. */}
      <Link
        href={path}
        tabIndex={-1}
        aria-hidden
        className="relative block aspect-16/10 bg-mint"
      >
        {fundraiser.coverImageUrl ? (
          <Image
            src={fundraiser.coverImageUrl}
            alt=""
            fill
            sizes="(max-width: 1024px) 100vw, 560px"
            className="object-cover"
            priority={priority}
          />
        ) : (
          <div className="flex h-full items-center justify-center">
            <Logo size={88} />
          </div>
        )}
      </Link>

      <div className="flex flex-1 flex-col gap-5 p-6 sm:p-8">
        <div className="space-y-1.5">
          <p className="text-sm text-primary/70">
            Featured fundraiser
            {fundraiser.location ? `, ${fundraiser.location}` : ""}
          </p>
          {/* Two lines at most, so every slide is the same height. */}
          <p className="line-clamp-2 text-balance text-2xl font-semibold leading-tight">
            <Link
              href={path}
              className="rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              {fundraiser.title}
            </Link>
          </p>
        </div>

        <div className="space-y-3">
          <p>
            <span className="text-4xl font-semibold tabular-nums tracking-tight">
              {kes.format(fundraiser.amountRaised)}
            </span>{" "}
            <span className="block text-sm text-primary/70 sm:inline">
              raised of {kes.format(fundraiser.goalAmount)}
            </span>
          </p>
          <div
            role="progressbar"
            aria-label="Progress toward the goal"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
            className="h-3 w-full overflow-hidden rounded-full bg-mint ring-1 ring-primary/10"
          >
            <div
              className="h-full origin-left rounded-full bg-primary motion-safe:animate-grow-x"
              style={{ width: `${progress}%` }}
            />
          </div>
          <p className="flex justify-between text-sm text-primary/70">
            <span>{progress}% of the goal</span>
            <span>
              {fundraiser.donorCount}{" "}
              {fundraiser.donorCount === 1 ? "donation" : "donations"}
            </span>
          </p>
        </div>

        <div className="mt-auto">
          <SpotlightActions
            fundraiserId={fundraiser._id}
            title={fundraiser.title}
            shareUrl={absoluteUrl(path)}
          />
        </div>
      </div>
    </article>
  );
}

/**
 * Shown while there is no real fundraiser to feature: the donation form,
 * drawn small. The amounts are the form's own suggestions and the payment
 * methods are the ones it accepts. No fundraiser, person or total is invented.
 */
function GivingPreview() {
  return (
    <div aria-hidden className={cn(CARD, "select-none p-6 sm:p-8")}>
      <div className="flex items-center gap-3">
        <Logo size={36} />
        <p className="font-semibold">How giving works</p>
      </div>

      <p className="mt-7 text-sm text-primary/70">Choose an amount</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        {AMOUNT_PRESETS_KES.map((amount) => (
          <div
            key={amount}
            className={cn(
              "rounded-2xl border px-4 py-3 text-lg font-semibold tabular-nums",
              amount === SELECTED_PRESET
                ? "border-primary bg-primary text-primary-foreground"
                : "border-primary/15",
            )}
          >
            KES {amount.toLocaleString("en-KE")}
          </div>
        ))}
      </div>

      <p className="mt-7 text-sm text-primary/70">Pay the way you already do</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {PAY_WITH.map((method) => (
          <span
            key={method}
            className="rounded-full bg-mint px-3.5 py-1.5 text-sm font-medium"
          >
            {method}
          </span>
        ))}
      </div>

      <div className="mt-8 rounded-full bg-secondary py-3.5 text-center font-semibold">
        Donate KES {SELECTED_PRESET.toLocaleString("en-KE")}
      </div>
    </div>
  );
}

/**
 * The picture beside the hero text. Real fundraisers when there are some, so
 * the page shows what GoUplift is rather than a stock photo: one card for one
 * fundraiser, a slideshow for several. The donation form otherwise.
 */
export function HeroStage({
  fundraisers,
}: {
  fundraisers: FundraiserCardData[];
}) {
  if (fundraisers.length === 0) return <GivingPreview />;

  if (fundraisers.length === 1) {
    return (
      <div className={CARD}>
        <Slide fundraiser={fundraisers[0]} priority />
      </div>
    );
  }

  return (
    <SpotlightCarousel label="Featured fundraisers" cardClassName={CARD}>
      {fundraisers.map((fundraiser, i) => (
        <Slide
          key={fundraiser._id}
          fundraiser={fundraiser}
          priority={i === 0}
        />
      ))}
    </SpotlightCarousel>
  );
}
