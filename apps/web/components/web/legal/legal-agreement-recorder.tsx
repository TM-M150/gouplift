"use client";

import * as React from "react";
import { usePathname } from "next/navigation";
import { useConvexAuth, useMutation } from "convex/react";
import { api } from "@gouplift/backend/api";
import {
  forgetLegalAgreement,
  hasRememberedLegalAgreement,
} from "@/lib/legal-agreement";

/**
 * Tells the server that the person ticked the Terms and Privacy box on the
 * sign-up page, once they are signed in. It renders nothing. It sits in the
 * root layout because for Google the sign-in finishes on whatever page they are
 * sent back to, not on the sign-up page.
 */
export function LegalAgreementRecorder() {
  const { isAuthenticated } = useConvexAuth();
  const acceptLegal = useMutation(api.users.acceptLegal);
  const pathname = usePathname();
  const tried = React.useRef(false);

  React.useEffect(() => {
    // Back on a sign-in or sign-up page means sign-up didn't finish (Google was
    // cancelled, say): the tick doesn't belong to whoever signs in next.
    if (pathname.startsWith("/sign-in") || pathname.startsWith("/sign-up")) {
      if (pathname.startsWith("/sign-in")) forgetLegalAgreement();
      return;
    }
    if (!isAuthenticated || tried.current) return;
    if (!hasRememberedLegalAgreement()) return;

    // Once per page load. If it fails the note stays, so the next page load
    // tries again until it is too old to count.
    tried.current = true;
    acceptLegal({}).then(forgetLegalAgreement, () => {});
  }, [isAuthenticated, pathname, acceptLegal]);

  return null;
}
