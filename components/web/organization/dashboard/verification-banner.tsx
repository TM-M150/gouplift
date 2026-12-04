import { Clock, TriangleAlert } from "lucide-react";

interface VerificationBannerProps {
  status: "UNVERIFIED" | "PENDING_REVIEW" | "VERIFIED" | "REJECTED";
  rejectionReason?: string;
}

// Shown at the top of the organization dashboard until the organization is
// verified. Unverified legacy organizations have nothing to show yet.
export function VerificationBanner({
  status,
  rejectionReason,
}: VerificationBannerProps) {
  if (status === "PENDING_REVIEW") {
    return (
      <div
        role="status"
        className="flex items-start gap-3 rounded-2xl bg-card p-4 shadow-sm ring-1 ring-primary/15"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-mint text-primary">
          <Clock className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium text-primary">
            Your documents are under review
          </p>
          <p className="text-sm text-muted-foreground">
            Our team is checking your registration documents. Your organization
            shows as unverified until that&apos;s done.
          </p>
        </div>
      </div>
    );
  }

  if (status === "REJECTED") {
    return (
      <div
        role="alert"
        className="flex items-start gap-3 rounded-2xl bg-card p-4 shadow-sm ring-1 ring-red-300"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-900">
          <TriangleAlert className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium">
            We couldn&apos;t verify your organization
          </p>
          {rejectionReason && (
            <p className="text-sm text-foreground/70 [overflow-wrap:anywhere]">
              {rejectionReason}
            </p>
          )}
        </div>
      </div>
    );
  }

  return null;
}
