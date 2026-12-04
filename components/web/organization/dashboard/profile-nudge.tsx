"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { ImagePlus } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { buttonVariants } from "@/components/ui/button";
import { ProfileNotice } from "@/components/web/organization/profile/profile-notice";

// Shown at the top of the dashboard, to the people who can edit the page, until
// the page has a logo and a description. Without them it shows a name in a
// green square and nothing else, which gives donors little to go on.
export function ProfileNudge({ slug }: { slug: string }) {
  const profile = useQuery(
    api.organizationProfile.getOrganizationProfileForEdit,
    {
      slug,
    },
  );
  if (!profile?.canEdit) return null;

  const settingsHref = `/organizations/${encodeURIComponent(profile.slug)}/settings`;

  // What staff took off comes first: it says why the page is missing a picture.
  if (profile.notice) {
    return (
      <ProfileNotice
        organizationId={profile._id}
        notice={profile.notice}
        className="rounded-2xl border-0 bg-card shadow-sm ring-1 ring-primary/15"
      >
        <Link href={settingsHref} className={buttonVariants({ size: "lg" })}>
          Edit profile
        </Link>
      </ProfileNotice>
    );
  }

  const missing = [
    !profile.logoUrl && "a logo",
    !profile.description && "a description",
  ].filter((item): item is string => Boolean(item));
  if (missing.length === 0) return null;

  return (
    <div className="flex flex-col gap-3 rounded-2xl bg-card p-4 shadow-sm ring-1 ring-primary/15 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-mint text-primary">
          <ImagePlus className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium text-primary">
            Finish your public page
          </p>
          <p className="text-sm text-muted-foreground">
            Add {missing.join(" and ")} so donors recognise you.
          </p>
        </div>
      </div>
      <Link href={settingsHref} className={buttonVariants({ size: "lg" })}>
        Edit profile
      </Link>
    </div>
  );
}
