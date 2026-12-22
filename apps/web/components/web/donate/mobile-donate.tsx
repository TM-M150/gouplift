"use client";

import * as React from "react";
import type { Id } from "@gouplift/backend/dataModel";
import {
  formatKesWhole,
  fundraiserProgress,
} from "@gouplift/shared/fundraiser-progress";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  useFundraiserActivity,
  type FundraiserActivity,
} from "@/components/web/fundraiser/use-fundraiser-activity";
import { DonateTrigger, useDonate } from "./donate-provider";

// A thumb's width: the smallest a button should be on a phone.
const PHONE_BUTTON = "h-11 text-base";

// The header is fixed over the top of the page, so a button that has gone
// under it is out of sight even though it is still on the screen.
const HEADER_ALLOWANCE = "-80px 0px 0px 0px";

/**
 * The totals and Donate, up by the title. On a phone the card they live in on
 * a wide screen is below the whole story and the comments, so a visitor would
 * have to scroll all the way down to see how much is raised, or to give.
 * Shown on phones and tablets only. What goes inside is the figures, drawn by
 * the server.
 */
export function MobileDonateSummary({
  disabled,
  children,
}: {
  disabled: boolean;
  children: React.ReactNode;
}) {
  const { setTopButtonInView } = useDonate();
  const buttonRef = React.useRef<HTMLDivElement>(null);

  // Tells the bar below when this button has been scrolled out of sight, which
  // is when the bar takes over.
  React.useEffect(() => {
    const button = buttonRef.current;
    if (!button) return;
    const observer = new IntersectionObserver(
      ([entry]) => setTopButtonInView(entry.isIntersecting),
      { rootMargin: HEADER_ALLOWANCE },
    );
    observer.observe(button);
    return () => observer.disconnect();
  }, [setTopButtonInView]);

  return (
    <Card className="py-5 lg:hidden">
      <CardContent className="space-y-4">
        {children}
        <div ref={buttonRef}>
          <DonateTrigger disabled={disabled} className={PHONE_BUTTON} />
        </div>
      </CardContent>
    </Card>
  );
}

/**
 * Donate, kept at the foot of the screen on a phone once the button up by the
 * title has scrolled away, with the total beside it. It is the last thing in
 * the page and sticks to the bottom of the screen, so at the very end of the
 * page it rests above the footer instead of covering it. Not drawn once
 * donations have closed.
 */
export function MobileDonateBar({
  fundraiserId,
  initial,
}: {
  fundraiserId: Id<"fundraisers">;
  initial: FundraiserActivity;
}) {
  const { topButtonInView } = useDonate();
  const { amountRaised, goalAmount } = useFundraiserActivity(
    fundraiserId,
    initial,
  );
  const progress = fundraiserProgress(amountRaised, goalAmount);

  return (
    <div
      // Hidden, it can't be tabbed to or read out, but it keeps its room so
      // the page doesn't jump as it comes and goes.
      inert={topButtonInView}
      className={cn(
        "sticky bottom-0 z-30 -mx-4 mt-6 bg-background shadow-[0_-6px_16px_-10px_rgb(0_0_0/0.25)] lg:hidden",
        "motion-safe:transition-opacity motion-safe:duration-200",
        topButtonInView && "pointer-events-none opacity-0",
      )}
    >
      {/* The bar's top edge doubles as the progress line. */}
      <div aria-hidden className="h-1 w-full bg-primary/10">
        <div className="h-full bg-primary" style={{ width: `${progress}%` }} />
      </div>
      <div className="flex items-center gap-3 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg leading-tight font-semibold tabular-nums text-primary">
            {formatKesWhole(amountRaised)}
          </p>
          <p className="truncate text-sm text-muted-foreground">
            raised of {formatKesWhole(goalAmount)}
          </p>
        </div>
        <DonateTrigger className={cn(PHONE_BUTTON, "w-auto shrink-0 px-6")} />
      </div>
    </div>
  );
}
