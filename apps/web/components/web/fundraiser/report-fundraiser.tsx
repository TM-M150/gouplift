"use client";

import { usePathname } from "next/navigation";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { api } from "@gouplift/backend/api";
import type { Id } from "@gouplift/backend/dataModel";
import {
  ReportControl,
  type ReportCopy,
  type ReportViewer,
} from "@/components/web/report/report-control";
import {
  FUNDRAISER_REPORT_REASON_LABELS,
  FUNDRAISER_REPORT_REASONS,
  type FundraiserReportReason,
} from "@gouplift/shared/fundraiser-reports";
import { signInHref } from "@gouplift/shared/safe-redirect";

export type { ReportViewer };

const COPY: ReportCopy = {
  noun: "fundraiser",
  whoIsNotTold: "The organizer",
  article: "a fundraiser",
  placeholder:
    "For example: the number in the story isn't the one on the organizer's page.",
};

interface ReportFundraiserViewProps {
  viewer: ReportViewer;
  fundraiserId: string;
  /** Where signing in leads back to this page. */
  signInLink: string;
  onReport: (
    reason: FundraiserReportReason,
    details: string | undefined,
  ) => Promise<void>;
}

/**
 * The small "Report" control under the donate card. It only draws what it is
 * given, so it can be previewed without a backend.
 */
export function ReportFundraiserView({
  viewer,
  fundraiserId,
  signInLink,
  onReport,
}: ReportFundraiserViewProps) {
  return (
    <ReportControl
      viewer={viewer}
      reviewHref={`/admin/fundraisers/${fundraiserId}`}
      signInLink={signInLink}
      onReport={onReport}
      copy={COPY}
      reasons={FUNDRAISER_REPORT_REASONS}
      labels={FUNDRAISER_REPORT_REASON_LABELS}
    />
  );
}

/** The control on the fundraiser page, wired to the backend. */
export function ReportFundraiser({
  fundraiserId,
  creatorId,
}: {
  fundraiserId: Id<"fundraisers">;
  creatorId: Id<"users">;
}) {
  const pathname = usePathname();
  const { isLoading, isAuthenticated } = useConvexAuth();
  const me = useQuery(api.users.getCurrentUser, isAuthenticated ? {} : "skip");
  const report = useMutation(api.fundraiserReports.report);

  let viewer: ReportViewer;
  if (isLoading) viewer = "loading";
  else if (!isAuthenticated) viewer = "signedOut";
  else if (!me) viewer = "loading";
  else if (me.role === "ADMIN" || me.role === "MODERATOR") viewer = "staff";
  else if (me._id === creatorId) viewer = "owner";
  else viewer = "signedIn";

  return (
    <ReportFundraiserView
      viewer={viewer}
      fundraiserId={fundraiserId}
      signInLink={signInHref(pathname)}
      onReport={async (reason, details) => {
        await report({ fundraiserId, reason, details });
      }}
    />
  );
}
