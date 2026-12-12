"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { ShieldAlert } from "lucide-react";
import { api } from "@gouplift/backend/api";
import type { Id } from "@gouplift/backend/dataModel";
import { SUPPORT_EMAIL } from "@gouplift/shared/site";

interface SuspensionBannerViewProps {
  /** What staff wrote for the team, when there is a record of it. */
  reason: string | null;
  /** Whether its fundraisers were suspended with it. */
  includedFundraisers: boolean;
  supportEmail: string | null;
}

/**
 * What the organization's team is told while it is suspended: what that means
 * for them, what staff said, and how to reach us. It only draws what it is
 * given, so it can be previewed without a backend.
 */
export function SuspensionBannerView({
  reason,
  includedFundraisers,
  supportEmail,
}: SuspensionBannerViewProps) {
  return (
    <div
      role="alert"
      className="space-y-3 rounded-2xl bg-card p-4 shadow-sm ring-1 ring-red-300"
    >
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-900">
          <ShieldAlert className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium">Your organization is suspended</p>
          <p className="text-sm text-foreground/70">
            Your public page is hidden and you can&apos;t start new fundraisers
            until we&apos;re done looking into it.
            {includedFundraisers &&
              " Your fundraisers are paused and aren't taking donations, and payouts are on hold."}
          </p>
        </div>
      </div>

      {reason && (
        <div className="space-y-1 rounded-xl bg-red-50 p-3 text-sm">
          <p className="font-medium">What we told you</p>
          <p className="[overflow-wrap:anywhere] whitespace-pre-line text-foreground/70">
            {reason}
          </p>
        </div>
      )}

      <p className="text-sm text-foreground/70">
        If you think this is a mistake, or you have fixed what we asked,{" "}
        {supportEmail ? (
          <>
            email{" "}
            <a
              href={`mailto:${supportEmail}`}
              className="underline underline-offset-4"
            >
              {supportEmail}
            </a>
            .
          </>
        ) : (
          <>
            get in touch from the{" "}
            <Link href="/help" className="underline underline-offset-4">
              Help page
            </Link>
            .
          </>
        )}
      </p>
    </div>
  );
}

/** The banner on the organization dashboard, wired to the backend. */
export function SuspensionBanner({
  organizationId,
}: {
  organizationId: Id<"organizations">;
}) {
  // Null unless the organization is suspended and you are in it (or staff).
  const suspension = useQuery(api.organizationSuspensions.mySuspension, {
    organizationId,
  });
  if (!suspension) return null;

  return (
    <SuspensionBannerView
      reason={suspension.reason}
      includedFundraisers={suspension.includedFundraisers}
      supportEmail={SUPPORT_EMAIL}
    />
  );
}
