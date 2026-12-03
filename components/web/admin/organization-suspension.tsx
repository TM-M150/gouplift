"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { DecisionDialog } from "@/components/web/admin/decision-dialog";
import {
  errorMessage,
  formatDate,
  formatDateTime,
} from "@/components/web/admin/utils";
import { VerificationBadge } from "@/components/web/organization/verification-badge";

// Staff suspend an organization when its page itself is the problem (it isn't
// who it says it is, it asks for money away from GoUplift). For one bad
// fundraiser, suspend that fundraiser instead.

const MIN_NOTE_LENGTH = 10;

type SuspensionData = NonNullable<
  FunctionReturnType<typeof api.organizationSuspensions.getForStaff>
>;
type SuspendedRow = FunctionReturnType<
  typeof api.organizationSuspensions.listSuspended
>[number];

function plural(count: number, one: string, many: string): string {
  return count === 1 ? `1 ${one}` : `${count} ${many}`;
}

function useSuspension(organizationId: Id<"organizations">) {
  return useQuery(api.organizationSuspensions.getForStaff, { organizationId });
}

/** A red "Suspended" badge for the heading of the review page. */
export function SuspendedBadge({
  organizationId,
}: {
  organizationId: Id<"organizations">;
}) {
  const data = useSuspension(organizationId);
  if (!data?.current) return null;
  return <Badge variant="destructive">Suspended</Badge>;
}

/**
 * Asks for the reason the team will read, and whether to take its fundraisers
 * down too. DecisionDialog only takes a note, so this one is its own.
 */
function SuspendDialog({
  open,
  onOpenChange,
  organizationName,
  fundraisersAtStake,
  tooManyFundraisers,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationName: string;
  fundraisersAtStake: number;
  tooManyFundraisers: boolean;
  onConfirm: (reason: string, includeFundraisers: boolean) => Promise<void>;
}) {
  const reasonId = React.useId();
  const fundraisersId = React.useId();
  const [reason, setReason] = React.useState("");
  const [include, setInclude] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const canInclude = fundraisersAtStake > 0 && !tooManyFundraisers;

  function handleOpenChange(next: boolean) {
    if (submitting) return;
    if (!next) {
      setReason("");
      setInclude(true);
      setError(null);
    }
    onOpenChange(next);
  }

  async function handleConfirm() {
    const trimmed = reason.trim();
    if (trimmed.length < MIN_NOTE_LENGTH) {
      setError(`Write at least ${MIN_NOTE_LENGTH} characters.`);
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onConfirm(trimmed, include && canInclude);
      setReason("");
      setInclude(true);
      onOpenChange(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{`Suspend “${organizationName}”?`}</DialogTitle>
          <DialogDescription>
            Its page, its place in lists and search, and the link on its
            fundraisers&apos; pages disappear straight away, and it can&apos;t
            start new fundraisers. The open reports on it are closed. Its team
            will read your reason: say only what they need to know, and never
            mention who reported it.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label htmlFor={reasonId}>Reason for the team</Label>
          <Textarea
            id={reasonId}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="e.g. The registration number on your page belongs to another organization. Please send us your registration certificate."
            className="min-h-28"
            disabled={submitting}
          />
        </div>

        {canInclude ? (
          <div className="flex items-start gap-3">
            <Checkbox
              id={fundraisersId}
              checked={include}
              onCheckedChange={(checked) => setInclude(checked === true)}
              disabled={submitting}
              className="mt-0.5"
            />
            <Label htmlFor={fundraisersId} className="font-normal leading-snug">
              {`Also suspend its ${plural(fundraisersAtStake, "fundraiser", "fundraisers")} and hold their payouts, so no donations come in and no money leaves while we look into it.`}
            </Label>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {tooManyFundraisers
              ? "It has too many fundraisers to suspend in one go. Suspend it on its own, then deal with its fundraisers one at a time."
              : "It has no open fundraisers to suspend."}
          </p>
        )}

        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={submitting}
            onClick={() => handleOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={submitting}
            onClick={handleConfirm}
          >
            {submitting ? "Working…" : "Suspend"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * At the top of the review page while the organization is suspended: what the
 * public and the team see, what staff told them, and the way to put it back.
 * Draws nothing otherwise.
 */
export function OrganizationSuspensionAlert({
  organizationId,
}: {
  organizationId: Id<"organizations">;
}) {
  const data = useSuspension(organizationId);
  const lift = useMutation(api.organizationSuspensions.lift);
  const [liftOpen, setLiftOpen] = React.useState(false);

  if (!data?.current) return null;
  const { current } = data;

  return (
    <section
      aria-labelledby="organization-suspended-heading"
      className="space-y-3 rounded-xl border border-destructive/50 bg-destructive/5 p-4"
    >
      <h2 id="organization-suspended-heading" className="font-semibold">
        It is suspended
      </h2>
      <p className="text-sm">
        The public can&apos;t see its page and it can&apos;t start new
        fundraisers.
        {current.placedByName && current.placedAt !== null
          ? ` Suspended by ${current.placedByName}, ${formatDateTime(current.placedAt)}.`
          : ""}{" "}
        {current.includedFundraisers
          ? `It took down ${plural(current.fundraisersSuspended, "fundraiser", "fundraisers")} with it and holds their payouts.`
          : "Its fundraisers were not suspended with it."}
      </p>
      {current.reason && (
        <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-line text-foreground/70">
          The team was told: {current.reason}
        </p>
      )}

      {data.canDecide ? (
        <Button type="button" onClick={() => setLiftOpen(true)}>
          Put it back
        </Button>
      ) : (
        <p className="text-sm text-foreground/70">
          You belong to this organization, so someone else on staff decides.
        </p>
      )}

      <DecisionDialog
        open={liftOpen}
        onOpenChange={setLiftOpen}
        title="Put this organization back?"
        description={
          current.includedFundraisers && current.fundraisersSuspended > 0
            ? `Its page and its place in lists come back, and so do the ${plural(current.fundraisersSuspended, "fundraiser", "fundraisers")} its suspension took down. Payout holds stay until an admin releases them.`
            : "Its page and its place in lists come back, and it can start fundraisers again."
        }
        confirmLabel="Put it back"
        noteLabel="Why it is being put back"
        notePlaceholder="e.g. They sent their registration certificate and it matches."
        minNoteLength={MIN_NOTE_LENGTH}
        onConfirm={async (note) => {
          const result = await lift({ organizationId, note });
          toast.success(
            result.fundraisersReinstated > 0
              ? `Put back, with ${plural(result.fundraisersReinstated, "fundraiser", "fundraisers")}.${
                  result.payoutsStillOnHold > 0
                    ? " Their payouts are still on hold until an admin releases them."
                    : ""
                }`
              : "Put back.",
          );
        }}
      />
    </section>
  );
}

function EarlierSuspension({
  suspension,
}: {
  suspension: SuspensionData["earlier"][number];
}) {
  return (
    <li className="space-y-1 text-sm text-muted-foreground">
      <p className="[overflow-wrap:anywhere]">
        {`Suspended ${formatDate(suspension.placedAt)} by ${suspension.placedByName}`}
        {suspension.liftedAt !== null &&
          `, put back ${formatDate(suspension.liftedAt)}`}
        {suspension.liftedByName && ` by ${suspension.liftedByName}`}
        {suspension.includedFundraisers && ", with its fundraisers"}
      </p>
      <p className="[overflow-wrap:anywhere] whitespace-pre-line">
        <span className="font-medium text-foreground">Team was told: </span>
        {suspension.reason}
      </p>
      {suspension.liftNote && (
        <p className="[overflow-wrap:anywhere] whitespace-pre-line">
          <span className="font-medium text-foreground">
            Put back because:{" "}
          </span>
          {suspension.liftNote}
        </p>
      )}
    </li>
  );
}

/**
 * Lower on the review page: the way to suspend the organization, and what has
 * happened before. Draws nothing when it is suspended already and never was
 * before (the alert at the top has what staff need).
 */
export function OrganizationSuspensionCard({
  organizationId,
  organizationName,
}: {
  organizationId: Id<"organizations">;
  organizationName: string;
}) {
  const data = useSuspension(organizationId);
  const suspend = useMutation(api.organizationSuspensions.suspend);
  const [open, setOpen] = React.useState(false);

  if (!data) return null;
  if (data.current && data.earlier.length === 0) return null;

  return (
    <section
      aria-labelledby="organization-suspension-heading"
      className="space-y-3"
    >
      <h2
        id="organization-suspension-heading"
        className="text-lg font-semibold"
      >
        Suspension
      </h2>

      {!data.current && (
        <>
          <p className="text-sm text-muted-foreground">
            Takes the organization off the public site until you put it back.
            Use it when the organization itself is the problem (it isn&apos;t
            who it says it is, or it asks for money away from GoUplift). For one
            bad fundraiser, suspend that fundraiser instead.
          </p>
          {data.canDecide ? (
            <Button
              type="button"
              variant="destructive"
              onClick={() => setOpen(true)}
            >
              Suspend this organization
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground">
              You belong to this organization, so someone else on staff decides.
            </p>
          )}
        </>
      )}

      {data.earlier.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-medium">Earlier suspensions</h3>
          <ul className="space-y-3">
            {data.earlier.map((suspension, index) => (
              <EarlierSuspension key={index} suspension={suspension} />
            ))}
          </ul>
        </div>
      )}

      <SuspendDialog
        open={open}
        onOpenChange={setOpen}
        organizationName={organizationName}
        fundraisersAtStake={data.fundraisersAtStake}
        tooManyFundraisers={data.tooManyFundraisers}
        onConfirm={async (reason, includeFundraisers) => {
          const result = await suspend({
            organizationId,
            reason,
            includeFundraisers,
          });
          toast.success(
            result.fundraisersSuspended > 0
              ? `Suspended, with ${plural(result.fundraisersSuspended, "fundraiser", "fundraisers")} (payouts on hold).`
              : "Suspended.",
          );
        }}
      />
    </section>
  );
}

function SuspendedOrganization({ row }: { row: SuspendedRow }) {
  return (
    <article className="space-y-3 rounded-xl border bg-background p-4">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-medium [overflow-wrap:anywhere]">{row.name}</h2>
          <VerificationBadge status={row.verificationStatus} />
        </div>
        <p className="text-sm text-muted-foreground">
          Registered by {row.ownerName ?? "an account that no longer exists"}
        </p>
      </div>

      <div className="space-y-1 text-sm">
        <p className="font-medium">
          Suspended {formatDateTime(row.placedAt)} by {row.placedByName}
        </p>
        <p className="text-muted-foreground">
          {row.includedFundraisers
            ? `With ${plural(row.fundraisersSuspended, "fundraiser", "fundraisers")} still down.`
            : "Its fundraisers were not suspended."}
        </p>
        <p className="[overflow-wrap:anywhere] whitespace-pre-line text-muted-foreground">
          The team was told: {row.reason}
        </p>
      </div>

      <Link
        href={`/admin/organizations/${row.organizationId}`}
        className={buttonVariants({ size: "sm" })}
      >
        Review
      </Link>
    </article>
  );
}

/** The organizations that are suspended now, the longest-suspended first. */
export function SuspendedOrganizationsQueue() {
  const rows = useQuery(api.organizationSuspensions.listSuspended);

  if (rows === undefined) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <p className="py-8 text-sm text-muted-foreground">
        No organizations are suspended.
      </p>
    );
  }

  return (
    <ul className="space-y-3">
      {rows.map((row) => (
        <li key={row.organizationId}>
          <SuspendedOrganization row={row} />
        </li>
      ))}
    </ul>
  );
}
