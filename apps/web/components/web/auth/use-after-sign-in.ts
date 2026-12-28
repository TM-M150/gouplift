"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useConvexAuth, useQuery } from "convex/react";

import { api } from "@gouplift/backend/api";
import { AFTER_SIGN_IN_DEFAULT } from "@gouplift/shared/safe-redirect";

/** Where staff start: the admin area. */
export const STAFF_HOME = "/admin";

// How long to wait to hear who has signed in before going on without knowing.
const GIVE_UP_AFTER_MS = 5000;

/**
 * Takes someone to where they were going once they have signed in. Staff who
 * weren't headed to a particular page go to the admin area instead of their
 * profile. Returns the function to call when the sign-in has worked.
 *
 * The backend learns who has signed in a moment after the sign-in itself, so
 * it is only asked then. If it is slow, they go where they were headed rather
 * than wait.
 */
export function useAfterSignIn(next: string): () => void {
  const router = useRouter();
  const { isAuthenticated } = useConvexAuth();
  const [signedIn, setSignedIn] = useState(false);
  const staffAccess = useQuery(
    api.admin.getStaffAccess,
    signedIn && isAuthenticated ? {} : "skip",
  );
  const gone = useRef(false);

  const go = useCallback(
    (to: string) => {
      if (gone.current) return;
      gone.current = true;
      router.push(to);
    },
    [router],
  );

  useEffect(() => {
    if (!signedIn || staffAccess === undefined) return;
    // Held-back staff count too: the admin area tells them why they are held.
    const isStaff = staffAccess.state !== "NOT_STAFF";
    go(isStaff && next === AFTER_SIGN_IN_DEFAULT ? STAFF_HOME : next);
  }, [signedIn, staffAccess, next, go]);

  useEffect(() => {
    if (!signedIn) return;
    const timer = setTimeout(() => go(next), GIVE_UP_AFTER_MS);
    return () => clearTimeout(timer);
  }, [signedIn, next, go]);

  return useCallback(() => setSignedIn(true), []);
}
