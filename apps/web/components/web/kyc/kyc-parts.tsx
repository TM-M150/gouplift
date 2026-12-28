"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import {
  IconBuildingBank,
  IconCheck,
  IconClock,
  IconCoins,
  IconDeviceMobile,
  IconFileDescription,
  IconId,
  IconReceiptTax,
  IconShieldLock,
  IconUserCheck,
} from "@tabler/icons-react";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { formatKes } from "@/components/web/kyc/format";
import { cn } from "@/lib/utils";
import { tierPayoutLimitKes } from "@gouplift/shared/kyc";

// The pieces the verification page is built from, so its forms look and
// behave like the sign-in pages and the create-fundraiser form.

/** What a heading in the form looks like, the same as the create form's questions. */
export const STEP_TITLE_CLASS =
  "text-xl font-semibold tracking-tight outline-none sm:text-2xl";

/** The input and select look shared by every form: tall, with room at the sides. */
export const INPUT_CLASS = "h-11 px-3.5";

/**
 * The same look for a dropdown's button. It names the size rule because the
 * dropdown's own height rule is more specific than a plain h-11, so on a
 * mouse the button would stay shorter than the boxes beside it. The grey
 * "Choose" it shows is just under the contrast minimum on the box's grey, so
 * it is darkened.
 */
export const SELECT_CLASS =
  "w-full px-3.5 data-[size=default]:h-11 data-placeholder:text-foreground/70";

/** A ready-made answer: white until ticked, then the deep-green outline on mint. */
export const CHOICE_CARD_CLASS =
  "flex cursor-pointer items-center gap-3 rounded-2xl border bg-background p-4 text-sm transition-colors hover:bg-muted/60 has-data-checked:border-primary has-data-checked:bg-mint has-data-checked:ring-1 has-data-checked:ring-primary has-data-checked:hover:bg-mint has-focus-visible:ring-3 has-focus-visible:ring-ring/30";

// ---- The two levels --------------------------------------------------------

const LEVELS = [
  {
    tier: 1,
    title: "Confirm who you are",
    detail: "Your ID, a mobile number in your name, and what the money is for.",
  },
  {
    tier: 2,
    title: "Back up your campaign",
    detail:
      "Evidence for the campaign, your KRA PIN and proof of your payout account.",
  },
] as const;

/**
 * Where the person is on the way to being paid: each level with what it lets
 * us pay out and whether it is done, under review or still to do.
 */
export function LevelLadder({
  tier,
  pendingTier,
}: {
  /** The highest level already approved (0 for none). */
  tier: number;
  /** The level now being reviewed, if one is. */
  pendingTier: number | null;
}) {
  return (
    <ol className="grid gap-3 sm:grid-cols-2">
      {LEVELS.map((level) => {
        const done = tier >= level.tier;
        const waiting = pendingTier === level.tier;
        const next = !done && !waiting && level.tier === tier + 1;
        return (
          <li
            key={level.tier}
            aria-current={next || waiting ? "step" : undefined}
            className={cn(
              "flex gap-3 rounded-2xl border p-4",
              done && "border-primary/30 bg-mint",
              (next || waiting) && "border-primary ring-1 ring-primary",
              !done && !next && !waiting && "bg-muted/40",
            )}
          >
            <span
              aria-hidden
              className={cn(
                "mt-0.5 grid size-6 shrink-0 place-items-center rounded-full",
                done
                  ? "bg-primary text-primary-foreground"
                  : "border border-primary/40 text-primary",
              )}
            >
              {done ? (
                <IconCheck className="size-3.5" stroke={3} />
              ) : waiting ? (
                <IconClock className="size-3.5" />
              ) : (
                <span className="text-xs font-semibold">{level.tier}</span>
              )}
            </span>
            <div className="min-w-0 space-y-1 text-sm">
              <p className="font-medium">
                Level {level.tier}: {level.title}
              </p>
              <p className="text-xs text-pretty text-foreground/70">
                {level.detail}
              </p>
              <p className="flex flex-wrap items-baseline gap-x-2 text-xs font-medium">
                <span className="whitespace-nowrap">
                  Payouts up to {formatKes(tierPayoutLimitKes(level.tier))}
                  <span className="sr-only">
                    {done
                      ? ". Done."
                      : waiting
                        ? ". Under review."
                        : next
                          ? ". Next."
                          : "."}
                  </span>
                </span>
                {(done || waiting) && (
                  <span
                    aria-hidden
                    className="font-normal whitespace-nowrap text-foreground/70"
                  >
                    {done ? "Done" : "Under review"}
                  </span>
                )}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

// ---- Steps and fields ------------------------------------------------------

/** The bar at the top of the form: how far through the steps the person is. */
export function StepProgress({
  current,
  total,
}: {
  current: number;
  total: number;
}) {
  const percent = total > 0 ? Math.round((current / total) * 100) : 0;
  return (
    <div>
      <div
        aria-hidden="true"
        className="h-1.5 w-full overflow-hidden rounded-full bg-primary/10"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none"
          style={{ width: `${percent}%` }}
        />
      </div>
      <span className="mt-2 block text-xs font-medium text-muted-foreground tabular-nums">
        Step {current} of {total}
      </span>
    </div>
  );
}

/** Which message to point a field at, for screen readers. */
export function describedBy(id: string, error?: string, hint?: string) {
  if (error) return `${id}-error`;
  if (hint) return `${id}-hint`;
  return undefined;
}

/**
 * A labelled field with its small print or, when something is wrong, its
 * error. The control inside is given the same `id`, `aria-invalid` and
 * `aria-describedby` by whoever writes it.
 */
export function KycField({
  id,
  label,
  hint,
  error,
  aside,
  children,
}: {
  id: string;
  label: string;
  hint?: ReactNode;
  error?: string;
  /** Small text opposite the label, such as a character count. */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Field>
      <div className="flex items-baseline justify-between gap-3">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {aside && (
          <span className="text-xs text-muted-foreground tabular-nums">
            {aside}
          </span>
        )}
      </div>
      {children}
      {error ? (
        <FieldError id={`${id}-error`} className="text-sm">
          {error}
        </FieldError>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </Field>
  );
}

// ---- The panel beside the form ---------------------------------------------

interface Need {
  icon: typeof IconId;
  title: string;
  detail: string;
}

const NEEDS: Record<"level1" | "level2" | "progress" | "organization", Need[]> =
  {
    level1: [
      {
        icon: IconId,
        title: "Your National ID or passport",
        detail: "And a clear photo of it. An ID needs a photo of both sides.",
      },
      {
        icon: IconDeviceMobile,
        title: "A Kenyan mobile number in your name",
        detail: "Payouts are sent to M-Pesa.",
      },
      {
        icon: IconCoins,
        title: "What the money is for",
        detail:
          "And roughly how much you expect to raise. An estimate is fine.",
      },
    ],
    level2: [
      {
        icon: IconFileDescription,
        title: "Evidence for your campaign",
        detail:
          "A hospital invoice, funeral notice, school fee structure, or a letter from your community or institution.",
      },
      {
        icon: IconReceiptTax,
        title: "Your KRA PIN and its certificate",
        detail: "In the same name as your ID.",
      },
      {
        icon: IconBuildingBank,
        title: "Proof of your payout account",
        detail:
          "A bank letter or statement header, or an M-Pesa statement, in your name.",
      },
    ],
    organization: [
      {
        icon: IconFileDescription,
        title: "Your registration documents",
        detail:
          "Which ones depends on the type of organization. The last step lists them.",
      },
      {
        icon: IconId,
        title: "IDs of you and another official",
        detail: "National ID or passport, front and back.",
      },
      {
        icon: IconBuildingBank,
        title: "Proof of the organization's payout account",
        detail:
          "A bank letter or statement header, or an M-Pesa Paybill or Till confirmation, in the organization's name.",
      },
      {
        icon: IconUserCheck,
        title: "Who owns or controls it",
        detail: "Each person's full name, ID number and a copy of their ID.",
      },
    ],
    progress: [
      {
        icon: IconFileDescription,
        title: "You send your details and documents",
        detail: "Each level is one short form.",
      },
      {
        icon: IconUserCheck,
        title: "A member of our team reviews them",
        detail: "A computer never decides this on its own.",
      },
      {
        icon: IconCoins,
        title: "Your payout limit goes up",
        detail: "You see the result on this page.",
      },
    ],
  };

const PANEL_TITLES = {
  level1: "Have these ready",
  level2: "Have these ready",
  organization: "Have these ready",
  progress: "How verification works",
} as const;

export type GuidanceKind = keyof typeof NEEDS;

/**
 * What to have to hand, and who sees it. On wide screens it fills the green
 * panel beside the form; on a phone, which has no panel, the same list opens
 * from a button above the form (see GuidanceDisclosure).
 */
export function KycGuidance({ kind }: { kind: GuidanceKind }) {
  return (
    <div>
      <h2 className="text-balance text-2xl font-semibold tracking-tight">
        {PANEL_TITLES[kind]}
      </h2>
      <ul className="mt-6 divide-y divide-sidebar-border border-y border-sidebar-border">
        {NEEDS[kind].map((need) => (
          <li key={need.title} className="flex gap-3 py-4">
            <need.icon
              className="mt-0.5 size-5 shrink-0 text-sidebar-primary"
              aria-hidden
            />
            <div className="space-y-0.5 text-sm">
              <p className="font-medium">{need.title}</p>
              <p className="text-pretty text-sidebar-foreground/75">
                {need.detail}
              </p>
            </div>
          </li>
        ))}
      </ul>
      <PrivacyNote className="mt-6 rounded-2xl bg-sidebar-accent p-4 text-sidebar-foreground [&_a]:text-sidebar-foreground" />
    </div>
  );
}

function PrivacyNote({ className }: { className?: string }) {
  return (
    <div className={cn("flex gap-3 text-sm", className)}>
      <IconShieldLock className="mt-0.5 size-5 shrink-0" aria-hidden />
      <p className="text-pretty">
        Only the members of our team who review them can see your documents.
        They are never shown publicly. Read how we handle them in our{" "}
        <Link
          href="/privacy"
          className="rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Privacy Policy
        </Link>
        .
      </p>
    </div>
  );
}

/** The same list for screens too small for the panel: closed until asked for. */
export function GuidanceDisclosure({ kind }: { kind: GuidanceKind }) {
  return (
    <details className="group rounded-2xl border bg-mint p-4 text-sm lg:hidden">
      <summary className="cursor-pointer rounded-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/30">
        {PANEL_TITLES[kind]}, and who sees your documents
      </summary>
      <ul className="mt-4 space-y-3">
        {NEEDS[kind].map((need) => (
          <li key={need.title} className="flex gap-3">
            <need.icon
              className="mt-0.5 size-4 shrink-0 text-primary"
              aria-hidden
            />
            <div className="space-y-0.5">
              <p className="font-medium">{need.title}</p>
              <p className="text-pretty text-foreground/70">{need.detail}</p>
            </div>
          </li>
        ))}
      </ul>
      <PrivacyNote className="mt-4 border-t pt-4 text-foreground/70" />
    </details>
  );
}
