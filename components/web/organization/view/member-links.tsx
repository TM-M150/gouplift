"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { LayoutDashboard, Pencil } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

/**
 * What the organization's own people can do from its public page: open the
 * dashboard (anyone who belongs to it, whatever their role, which is who the
 * dashboard lets in) and edit the profile (owners and admins only).
 *
 * The backend is asked after the page loads, so the page itself stays the same
 * for everyone, and nothing shows while that is unanswered or when the answer
 * is no.
 */
export function MemberLinks({
  organizationId,
  slug,
}: {
  organizationId: string;
  slug: string;
}) {
  const role = useQuery(api.organizations.getMyMembershipRole, {
    organizationId: organizationId as Id<"organizations">,
  });
  if (!role) return null;

  const base = `/organizations/${encodeURIComponent(slug)}`;
  const canEditProfile = role === "OWNER" || role === "ADMIN";

  return (
    <>
      <Link
        href={`${base}/dashboard`}
        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3.5 text-sm font-semibold text-primary hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        <LayoutDashboard className="size-3.5" aria-hidden />
        Manage
        <span className="sr-only"> organization</span>
      </Link>
      {canEditProfile && (
        <Link
          href={`${base}/settings`}
          className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-white ring-1 ring-white/40 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          <Pencil className="size-3.5" aria-hidden />
          Edit profile
        </Link>
      )}
    </>
  );
}
