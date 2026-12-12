"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { api } from "@gouplift/backend/api";
import type { Id } from "@gouplift/backend/dataModel";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DecisionDialog } from "@/components/web/admin/decision-dialog";
import { WRAPPING_BADGE } from "@/components/web/admin/fundraiser-reports";
import { VerificationBadge } from "@/components/web/organization/verification-badge";
import { formatDateTime } from "@/components/web/admin/utils";
import {
  MIN_HANDLED_NOTE_LENGTH,
  ORGANIZATION_REPORT_REASON_LABELS,
} from "@gouplift/shared/organization-reports";

type ReportsData = NonNullable<
  FunctionReturnType<typeof api.organizationReports.getForStaff>
>;
type Report = ReportsData["reports"][number];
type ReportedRow = FunctionReturnType<
  typeof api.organizationReports.listReported
>[number];

function countLabel(count: number): string {
  return count === 1 ? "1 report" : `${count} reports`;
}

function OpenReport({ report }: { report: Report }) {
  return (
    <li className="space-y-2 rounded-xl border bg-background p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="secondary" className={WRAPPING_BADGE}>
          {ORGANIZATION_REPORT_REASON_LABELS[report.reason]}
        </Badge>
        <span className="text-xs text-muted-foreground">
          {formatDateTime(report.createdAt)}
        </span>
      </div>
      {report.details && (
        <p className="[overflow-wrap:anywhere] whitespace-pre-line">
          {report.details}
        </p>
      )}
      <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
        From {report.reporterName} ({report.reporterEmail})
      </p>
    </li>
  );
}

function ClosedReport({ report }: { report: Report }) {
  return (
    <li className="space-y-1 text-sm text-muted-foreground">
      <p className="[overflow-wrap:anywhere]">
        {ORGANIZATION_REPORT_REASON_LABELS[report.reason]}
        {" · "}
        {report.status === "ACTIONED" ? "handled" : "closed without action"}
        {report.resolvedByName && ` by ${report.resolvedByName}`}
        {report.resolvedAt !== null && `, ${formatDateTime(report.resolvedAt)}`}
      </p>
      {report.details && (
        <p className="[overflow-wrap:anywhere] whitespace-pre-line">
          {report.details}
        </p>
      )}
      {report.resolutionNote && (
        <p className="[overflow-wrap:anywhere]">
          <span className="font-medium text-foreground">Staff note: </span>
          {report.resolutionNote}
        </p>
      )}
    </li>
  );
}

/**
 * The reports made about one organization, on its review page: the ones
 * waiting (with the two ways to close them) and then the ones already dealt
 * with. Draws nothing when nobody has ever reported it.
 */
export function OrganizationReportsSection({
  organizationId,
}: {
  organizationId: Id<"organizations">;
}) {
  const data = useQuery(api.organizationReports.getForStaff, {
    organizationId,
  });
  const dismissReports = useMutation(api.organizationReports.dismissReports);
  const markHandled = useMutation(api.organizationReports.markHandled);
  const [dismissOpen, setDismissOpen] = React.useState(false);
  const [handledOpen, setHandledOpen] = React.useState(false);

  if (!data || data.reports.length === 0) return null;

  const open = data.reports.filter((report) => report.status === "OPEN");
  const earlier = data.reports.filter((report) => report.status !== "OPEN");
  const closesWhat =
    open.length === 1 ? "the report waiting" : `all ${open.length} waiting`;

  return (
    <section
      aria-labelledby="organization-reports-heading"
      className="space-y-3"
    >
      <h2 id="organization-reports-heading" className="text-lg font-semibold">
        {open.length === 0
          ? "No reports waiting"
          : `${countLabel(open.length)} waiting`}
      </h2>

      {open.length > 0 && (
        <>
          <p className="text-sm text-muted-foreground">
            Reports only ask staff to look, and nothing happens to the
            organization until one of you decides. It is never told who reported
            it. If something is wrong, take it off the public page, hold payouts
            or suspend a fundraiser first, then close the reports here and say
            what you did.
          </p>
          <ul className="space-y-3">
            {open.map((report) => (
              <OpenReport key={report._id} report={report} />
            ))}
          </ul>
          {data.canDecide ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" onClick={() => setHandledOpen(true)}>
                Mark as handled
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDismissOpen(true)}
              >
                Dismiss the reports
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              You belong to this organization, so someone else on staff decides
              on these reports.
            </p>
          )}
        </>
      )}

      {earlier.length > 0 && (
        <div className="space-y-2 pt-2">
          <h3 className="text-sm font-medium">Earlier reports</h3>
          <ul className="space-y-3">
            {earlier.map((report) => (
              <ClosedReport key={report._id} report={report} />
            ))}
          </ul>
        </div>
      )}

      <DecisionDialog
        open={handledOpen}
        onOpenChange={setHandledOpen}
        title="Mark the reports as handled?"
        description={`This closes ${closesWhat}. Say what you did about it, for the record. The organization isn't told.`}
        confirmLabel="Mark as handled"
        noteLabel="What was done"
        notePlaceholder="e.g. Cleared the website, which went to a different organization."
        minNoteLength={MIN_HANDLED_NOTE_LENGTH}
        onConfirm={async (note) => {
          await markHandled({ organizationId, note });
          toast.success("Reports marked as handled.");
        }}
      />

      <DecisionDialog
        open={dismissOpen}
        onOpenChange={setDismissOpen}
        title="Dismiss the reports?"
        description={`You looked and the organization can stay as it is. This closes ${closesWhat}. If someone reports it again, it comes back to the queue.`}
        confirmLabel="Dismiss"
        noteLabel="Why it can stay (optional)"
        notePlaceholder="e.g. The registration number matches the public register."
        minNoteLength={0}
        onConfirm={async (note) => {
          await dismissReports({
            organizationId,
            note: note || undefined,
          });
          toast.success("Reports dismissed.");
        }}
      />
    </section>
  );
}

function ReportedOrganization({ row }: { row: ReportedRow }) {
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

      <div className="space-y-1">
        <p className="text-sm font-medium">
          {countLabel(row.reportCount)}, first{" "}
          {formatDateTime(row.firstReportedAt)}
        </p>
        <ul className="flex flex-wrap gap-2">
          {row.reasons.map(({ reason, count }) => (
            <li key={reason} className="max-w-full">
              <Badge variant="secondary" className={WRAPPING_BADGE}>
                {ORGANIZATION_REPORT_REASON_LABELS[reason]}
                {count > 1 && ` ×${count}`}
              </Badge>
            </li>
          ))}
        </ul>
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

/**
 * Organizations with reports waiting: the most reported first, and among those
 * the one reported longest ago.
 */
export function ReportedOrganizationsQueue() {
  const rows = useQuery(api.organizationReports.listReported);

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
        No organizations have reports waiting.
      </p>
    );
  }

  return (
    <ul className="space-y-3">
      {rows.map((row) => (
        <li key={row.organizationId}>
          <ReportedOrganization row={row} />
        </li>
      ))}
    </ul>
  );
}
