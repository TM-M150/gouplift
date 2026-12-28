"use client";

import { useQuery } from "convex/react";

import { api } from "@gouplift/backend/api";
import { authClient } from "@/lib/auth-client";

/**
 * Whether the person signed in holds a staff role. It is also true for staff
 * who are held back (for example an unconfirmed email), so the admin area can
 * tell them why; it is never true for anyone else, or for a visitor.
 */
export function useIsStaff(): boolean {
  const { data: session } = authClient.useSession();
  const staffAccess = useQuery(api.admin.getStaffAccess, session ? {} : "skip");
  return staffAccess !== undefined && staffAccess.state !== "NOT_STAFF";
}
