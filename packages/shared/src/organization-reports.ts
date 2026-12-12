import {
  MAX_REPORT_DETAILS_LENGTH,
  MIN_OTHER_DETAILS_LENGTH,
} from "./fundraiser-reports";

// Reporting an organization. Shared by the report form (client) and the Convex
// functions, so both agree on what a report may say.
//
// A report only tells staff to take a look. Nothing happens to an organization
// because of how many reports it has: a person on staff decides, so a crowd
// (or a rival) can't damage an organization just by clicking. What a report
// may say is the same as for a fundraiser (see packages/shared/src/fundraiser-reports.ts).

export const ORGANIZATION_REPORT_REASONS = [
  "NOT_REAL",
  "MISLEADING_PAGE",
  "OFF_PLATFORM_PAYMENT",
  "IMPERSONATION",
  "PROHIBITED",
  "OTHER",
] as const;
export type OrganizationReportReason =
  (typeof ORGANIZATION_REPORT_REASONS)[number];

export const ORGANIZATION_REPORT_REASON_LABELS: Record<
  OrganizationReportReason,
  string
> = {
  NOT_REAL: "It isn't a real organization, or isn't who it says it is",
  MISLEADING_PAGE: "Its logo, description or website is misleading",
  OFF_PLATFORM_PAYMENT: "It asks for money or details away from GoUplift",
  IMPERSONATION: "It is pretending to be another organization",
  PROHIBITED: "It isn't allowed on GoUplift (illegal, hateful or harmful)",
  OTHER: "Something else",
};

export { MAX_REPORT_DETAILS_LENGTH, MIN_OTHER_DETAILS_LENGTH };

/** How many organizations one person can report in a day. */
export const MAX_ORGANIZATION_REPORTS_PER_DAY = 10;
export const ORGANIZATION_REPORT_WINDOW_MS = 24 * 60 * 60 * 1000;

/** What staff write when they close reports as handled: what was done. */
export const MIN_HANDLED_NOTE_LENGTH = 10;
