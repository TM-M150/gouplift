import type { ReactNode } from "react";
import { IconPhoto } from "@tabler/icons-react";
import { ContourLines } from "@/components/web/auth/contour-lines";
import { FUNDRAISER_TYPE_CHOICES } from "./form-questions";
import { cn } from "@/lib/utils";

// The page around the create form: the questions on the left and, on wide
// screens, a deep-green panel on the right (the same look as the sign-in
// pages) that shows the fundraiser taking shape as it is answered.

// The same format the fundraiser cards use.
const currencyFormatter = new Intl.NumberFormat("en-KE", {
  style: "currency",
  currency: "KES",
  maximumFractionDigits: 0,
});

/** "2027-01-10" as "10 Jan 2027", or null if it isn't a date. */
function formatEndDate(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  // UTC, because the date was typed as a calendar day and not a moment.
  return date.toLocaleDateString("en-KE", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/**
 * The questions (children) beside the preview panel. The panel is only shown
 * from wide screens up; on a phone the cover photo question shows its own
 * picture instead.
 */
export function FormShell({
  children,
  preview,
}: {
  children: ReactNode;
  /** Left out while the form is loading: the panel is shown empty. */
  preview?: ReactNode;
}) {
  return (
    <div className="grid rounded-2xl border bg-card shadow-sm lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      {children}
      {/* Not an <aside>: it would be a page landmark inside the page's main one. */}
      <div className="relative hidden rounded-r-2xl bg-sidebar text-sidebar-foreground lg:block">
        <div
          aria-hidden="true"
          className="absolute inset-0 overflow-hidden rounded-r-2xl"
        >
          <ContourLines className="size-full text-sidebar-primary" />
        </div>
        {/* Stays in view while the questions are scrolled. */}
        <div className="sticky top-24 p-8 xl:p-10">{preview}</div>
      </div>
    </div>
  );
}

export interface FundraiserPreviewProps {
  /** One of the counties, or "" before one is chosen. */
  county: string;
  /** A category value such as "MEDICAL", or "". */
  type: string;
  title: string;
  story: string;
  /** The goal as typed, in shillings. */
  goal: string;
  /** "YYYY-MM-DD". */
  endDate: string;
  /** Who it is for, when that is not the person themselves. */
  forName: string;
  coverUrl: string | null;
  /** What to say where the cover photo will go. */
  coverNote: string;
}

/**
 * A fundraiser card as it will look, filled in from the answers so far. What
 * is not answered yet shows as a faded hint.
 */
export function FundraiserPreview({
  county,
  type,
  title,
  story,
  goal,
  endDate,
  forName,
  coverUrl,
  coverNote,
}: FundraiserPreviewProps) {
  const typeLabel = FUNDRAISER_TYPE_CHOICES.find(
    (choice) => choice.value === type,
  )?.label;
  const goalAmount = Number(goal);
  const hasGoal = goal !== "" && Number.isFinite(goalAmount) && goalAmount > 0;
  const ends = formatEndDate(endDate);
  const place = [county, forName ? `For ${forName}` : ""]
    .filter(Boolean)
    .join(" · ");

  return (
    <div>
      <h2 className="text-balance text-2xl font-semibold tracking-tight">
        Your fundraiser takes shape here
      </h2>
      <p className="mt-2 text-pretty text-sm text-sidebar-foreground/75">
        This is roughly how donors will see it. It fills in as you answer.
      </p>

      <div className="mt-8 overflow-hidden rounded-2xl bg-card text-card-foreground shadow-xl shadow-black/25">
        <div className="relative aspect-video w-full bg-mint">
          {coverUrl ? (
            // next/image doesn't support blob: URLs, so this stays a plain
            // <img>: it is a local picture already in memory, not something
            // Next's image optimizer could do anything with.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={coverUrl}
              alt="Your cover photo"
              className="size-full object-cover"
            />
          ) : (
            <div className="relative flex size-full flex-col items-center justify-center gap-2 overflow-hidden px-6 text-center text-sm text-muted-foreground">
              <ContourLines className="absolute inset-0 size-full text-primary opacity-[0.07]" />
              <IconPhoto className="relative size-7" aria-hidden />
              <span className="relative text-pretty">{coverNote}</span>
            </div>
          )}
          {typeLabel && (
            <span className="absolute top-3 left-3 rounded-full bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground">
              {typeLabel}
            </span>
          )}
        </div>

        <div className="space-y-4 p-5">
          <div>
            <h3
              className={cn(
                "line-clamp-2 text-lg leading-snug font-semibold",
                !title && "font-medium text-muted-foreground italic",
              )}
            >
              {title || "Your title shows here"}
            </h3>
            <p
              className={cn(
                "mt-1 text-sm text-muted-foreground",
                !place && "italic",
              )}
            >
              {place || "Your county"}
            </p>
          </div>

          {story && (
            <p className="line-clamp-3 text-sm text-pretty text-muted-foreground">
              {story}
            </p>
          )}

          <div className="space-y-1.5">
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted" />
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium">{currencyFormatter.format(0)}</span>
              <span
                className={cn("text-muted-foreground", !hasGoal && "italic")}
              >
                {hasGoal
                  ? `of ${currencyFormatter.format(goalAmount)}`
                  : "Goal not set yet"}
              </span>
            </div>
          </div>

          {ends && <p className="text-xs text-muted-foreground">Ends {ends}</p>}
        </div>
      </div>
    </div>
  );
}
