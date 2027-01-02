"use client";

import * as React from "react";
import Link from "next/link";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

const LINK_CLASS =
  "rounded-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2";

/**
 * Shown when someone raises money for another person. The note says what they
 * are about to share and what they need first; the tick is their word that they
 * have it. Like the Terms box it starts empty, and the Terms section opens in a
 * new tab so a half-filled form isn't lost by reading it.
 */
export function OthersConsentBox({
  id,
  checked,
  onCheckedChange,
  error,
  className,
  ref,
}: {
  id: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  /** What to tell the person when the box is still empty. */
  error?: string | null;
  className?: string;
  ref?: React.Ref<HTMLElement>;
}) {
  const errorId = `${id}-error`;
  const noteId = `${id}-note`;
  return (
    <div className={cn("space-y-3", className)}>
      <p id={noteId} className="text-sm leading-snug text-muted-foreground">
        You’re raising money for someone else, so their details, photos and
        story will be shown publicly. Before you publish, get their agreement in
        writing, or their parent’s or guardian’s if they are under 18 or can’t
        decide for themselves.{" "}
        <Link
          href="/terms#other-people-in-your-campaign"
          target="_blank"
          rel="noopener noreferrer"
          className={LINK_CLASS}
        >
          What this means
        </Link>
      </p>
      <div className="flex items-start gap-3">
        <Checkbox
          id={id}
          ref={ref}
          checked={checked}
          onCheckedChange={(next) => onCheckedChange(next === true)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${noteId} ${errorId}` : noteId}
          className="mt-0.5"
        />
        <Label htmlFor={id} className="block text-sm leading-snug font-normal">
          I have the consent of the person I’m raising money for (or of their
          parent or guardian) to share their details, photos and story.
        </Label>
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
