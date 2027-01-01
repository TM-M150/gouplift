"use client";

import * as React from "react";
import Link from "next/link";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

const LINK_CLASS =
  "rounded-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2";

/**
 * The box people tick to agree to the Terms of Use and Privacy Policy. It
 * starts empty, always, and the words say what the tick means. The documents
 * open in a new tab so a half-filled form isn't lost by reading them.
 */
export function LegalAgreementBox({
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
  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-start gap-3">
        <Checkbox
          id={id}
          ref={ref}
          checked={checked}
          onCheckedChange={(next) => onCheckedChange(next === true)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="mt-0.5"
        />
        <Label htmlFor={id} className="block text-sm leading-snug font-normal">
          I agree to the{" "}
          <Link
            href="/terms"
            target="_blank"
            rel="noopener noreferrer"
            className={LINK_CLASS}
          >
            Terms of Use
          </Link>{" "}
          and have read the{" "}
          <Link
            href="/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className={LINK_CLASS}
          >
            Privacy Policy
          </Link>
          .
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
