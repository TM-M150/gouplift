"use client";

import * as React from "react";
import Link from "next/link";
import { ConvexError } from "convex/values";
import { Check, Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Textarea } from "@/components/ui/textarea";
import {
  checkReportDetails,
  MAX_REPORT_DETAILS_LENGTH,
} from "@gouplift/shared/fundraiser-reports";

// The small "Report" control and its dialog, shared by the things people can
// report (a fundraiser, an organization). What differs between them is passed
// in; how it behaves is the same.

/**
 * Who is looking. "loading" also covers a signed-in person whose account can't
 * be found, so nothing is drawn rather than a button that can't work.
 * "owner" is whoever the report would be about: the organizer of a fundraiser,
 * or someone who belongs to the organization.
 */
export type ReportViewer =
  "loading" | "signedOut" | "signedIn" | "owner" | "staff";

export interface ReportCopy {
  /** What is being reported, as it reads in "Report this ___". */
  noun: string;
  /** Who isn't told who reported: "The organizer", "The organization". */
  whoIsNotTold: string;
  /** "a fundraiser", "an organization". */
  article: string;
  placeholder: string;
}

export interface ReportOptions<R extends string> {
  reasons: readonly R[];
  labels: Record<R, string>;
}

/**
 * What a person sees when sending fails. The server's own reasons ("You've sent
 * a lot of reports today") are for them; anything else is not worth showing.
 */
function failureMessage(error: unknown): string {
  if (error instanceof ConvexError) return String(error.data);
  return "Something went wrong. Please try again.";
}

function ReportDialog<R extends string>({
  open,
  onOpenChange,
  onSubmit,
  copy,
  reasons,
  labels,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (reason: R, details: string | undefined) => Promise<void>;
  copy: ReportCopy;
} & ReportOptions<R>) {
  const detailsId = React.useId();
  const [reason, setReason] = React.useState<R | null>(null);
  const [details, setDetails] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const tooLong = details.length > MAX_REPORT_DETAILS_LENGTH;

  function handleOpenChange(next: boolean) {
    if (submitting) return;
    if (!next) {
      setReason(null);
      setDetails("");
      setError(null);
    }
    onOpenChange(next);
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!reason) {
      setError("Choose what's wrong with it.");
      return;
    }
    const checked = checkReportDetails(reason, details);
    if (!checked.ok) {
      setError(checked.problem);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      await onSubmit(reason, checked.details);
      setReason(null);
      setDetails("");
      onOpenChange(false);
    } catch (err) {
      setError(failureMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Report this {copy.noun}</DialogTitle>
          <DialogDescription>
            {`GoUplift staff will take a look. ${copy.whoIsNotTold} isn't told who reported it, and nothing happens to ${copy.article} just because it was reported.`}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <RadioGroup
            value={reason ?? ""}
            onValueChange={(value) => {
              setReason(value as R);
              // The message was about the choice as it was.
              if (error) setError(null);
            }}
            aria-label={`What's wrong with this ${copy.noun}?`}
            disabled={submitting}
          >
            {reasons.map((value) => (
              <Label
                key={value}
                className="flex items-center gap-3 rounded-lg border p-3 font-normal"
              >
                <RadioGroupItem value={value} />
                {labels[value]}
              </Label>
            ))}
          </RadioGroup>

          <div className="space-y-2">
            <Label htmlFor={detailsId}>
              {reason === "OTHER"
                ? "What is wrong?"
                : "Anything else we should know? (optional)"}
            </Label>
            <Textarea
              id={detailsId}
              value={details}
              onChange={(event) => {
                setDetails(event.target.value);
                if (error) setError(null);
              }}
              placeholder={copy.placeholder}
              className="min-h-24"
              maxLength={MAX_REPORT_DETAILS_LENGTH + 200}
              disabled={submitting}
              aria-invalid={tooLong ? true : undefined}
            />
            <p
              className={
                tooLong
                  ? "text-xs text-destructive"
                  : "text-xs text-muted-foreground"
              }
            >
              {details.length.toLocaleString("en-US")} /{" "}
              {MAX_REPORT_DETAILS_LENGTH.toLocaleString("en-US")}
            </p>
          </div>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          {/* Stays in view when the form is taller than a small screen. */}
          <DialogFooter className="sticky -bottom-6 -mx-6 -mb-6 border-t bg-popover px-6 pt-4 pb-6">
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => handleOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Working…" : "Send report"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export const REPORT_LINK_CLASS =
  "-my-3 inline-flex items-center gap-1.5 py-3 text-sm text-foreground/70 underline-offset-4 hover:text-foreground hover:underline";

/**
 * The small "Report" control. It only draws what it is given, so it can be
 * previewed without a backend.
 */
export function ReportControl<R extends string>({
  viewer,
  reviewHref,
  signInLink,
  onReport,
  copy,
  reasons,
  labels,
}: {
  viewer: ReportViewer;
  /** Where staff go to look at it. */
  reviewHref: string;
  /** Where signing in leads back to this page. */
  signInLink: string;
  onReport: (reason: R, details: string | undefined) => Promise<void>;
  copy: ReportCopy;
} & ReportOptions<R>) {
  const [open, setOpen] = React.useState(false);
  const [reported, setReported] = React.useState(false);

  // Whoever it would be about has nothing to report, and nothing is drawn until
  // we know who is looking.
  if (viewer === "loading" || viewer === "owner") return null;

  if (viewer === "staff") {
    return (
      <Link href={reviewHref} className={REPORT_LINK_CLASS}>
        <Flag className="size-4" aria-hidden />
        Review in admin
      </Link>
    );
  }

  if (viewer === "signedOut") {
    return (
      <Link href={signInLink} className={REPORT_LINK_CLASS}>
        <Flag className="size-4" aria-hidden />
        Sign in to report this {copy.noun}
      </Link>
    );
  }

  if (reported) {
    // The same words whether or not this was the first report, so nobody can
    // tell from here what staff already have.
    return (
      <p
        role="status"
        className="inline-flex items-center gap-1.5 text-sm text-foreground/70"
      >
        <Check className="size-4" aria-hidden />
        Thanks. We&apos;ll take a look.
      </p>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={REPORT_LINK_CLASS}
      >
        <Flag className="size-4" aria-hidden />
        Report this {copy.noun}
      </button>

      <ReportDialog
        open={open}
        onOpenChange={setOpen}
        copy={copy}
        reasons={reasons}
        labels={labels}
        onSubmit={async (reason, details) => {
          await onReport(reason, details);
          setReported(true);
        }}
      />
    </>
  );
}
