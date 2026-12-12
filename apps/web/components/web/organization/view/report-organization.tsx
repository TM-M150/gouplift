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
  ORGANIZATION_REPORT_REASON_LABELS,
  ORGANIZATION_REPORT_REASONS,
  type OrganizationReportReason,
} from "@gouplift/shared/organization-reports";
import { signInHref } from "@gouplift/shared/safe-redirect";

const COPY: ReportCopy = {
  noun: "organization",
  whoIsNotTold: "The organization",
  article: "an organization",
  placeholder:
    "For example: the website on its page isn't the one on its registration papers.",
};

interface ReportOrganizationViewProps {
  viewer: ReportViewer;
  organizationId: string;
  /** Where signing in leads back to this page. */
  signInLink: string;
  onReport: (
    reason: OrganizationReportReason,
    details: string | undefined,
  ) => Promise<void>;
}

/**
 * The small "Report this organization" control at the bottom of its page. It
 * only draws what it is given, so it can be previewed without a backend.
 */
export function ReportOrganizationView({
  viewer,
  organizationId,
  signInLink,
  onReport,
}: ReportOrganizationViewProps) {
  return (
    <ReportControl
      viewer={viewer}
      reviewHref={`/admin/organizations/${organizationId}`}
      signInLink={signInLink}
      onReport={onReport}
      copy={COPY}
      reasons={ORGANIZATION_REPORT_REASONS}
      labels={ORGANIZATION_REPORT_REASON_LABELS}
    />
  );
}

/** The control on the organization page, wired to the backend. */
export function ReportOrganization({
  organizationId,
}: {
  organizationId: Id<"organizations">;
}) {
  const pathname = usePathname();
  const { isLoading, isAuthenticated } = useConvexAuth();
  const me = useQuery(api.users.getCurrentUser, isAuthenticated ? {} : "skip");
  // Whether they belong to this organization, in any role.
  const role = useQuery(
    api.organizations.getMyMembershipRole,
    isAuthenticated ? { organizationId } : "skip",
  );
  const report = useMutation(api.organizationReports.report);

  let viewer: ReportViewer;
  if (isLoading) viewer = "loading";
  else if (!isAuthenticated) viewer = "signedOut";
  else if (!me || role === undefined) viewer = "loading";
  else if (me.role === "ADMIN" || me.role === "MODERATOR") viewer = "staff";
  else if (role !== null) viewer = "owner";
  else viewer = "signedIn";

  return (
    <ReportOrganizationView
      viewer={viewer}
      organizationId={organizationId}
      signInLink={signInHref(pathname)}
      onReport={async (reason, details) => {
        await report({ organizationId, reason, details });
      }}
    />
  );
}
