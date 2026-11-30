"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { Pencil } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";

/**
 * A link to the profile editor, for the organization's own owner and admins and
 * nobody else. It is asked of the backend after the page loads (so the page
 * itself stays the same for everyone), and it shows nothing while that is
 * unanswered or when the answer is no.
 */
export function EditProfileLink({
  organizationId,
  slug,
}: {
  organizationId: string;
  slug: string;
}) {
  const role = useQuery(api.organizations.getMyMembershipRole, {
    organizationId: organizationId as Id<"organizations">,
  });
  if (role !== "OWNER" && role !== "ADMIN") return null;

  return (
    <Link
      href={`/organizations/${encodeURIComponent(slug)}/settings`}
      className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-white ring-1 ring-white/40 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
    >
      <Pencil className="size-3.5" aria-hidden />
      Edit profile
    </Link>
  );
}
