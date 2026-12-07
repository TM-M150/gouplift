"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { phoneGateRedirect } from "@/lib/phone-gate";

/**
 * Takes anyone who is signed in but hasn't confirmed their phone number to the
 * page that asks for it, wherever they are on the site. It shows nothing itself.
 *
 * It is the page-side half of a rule the server already holds (an account whose
 * number isn't confirmed counts as signed out there), so it can't be skipped to
 * get at anything. The rules for which pages stay open are in lib/phone-gate.ts.
 */
export function PhoneGate() {
  const router = useRouter();
  const pathname = usePathname();
  const { data } = authClient.useSession();
  const signedIn = !!data?.user;
  const confirmed = data?.user?.phoneNumberVerified === true;

  React.useEffect(() => {
    const destination = phoneGateRedirect({
      pathname,
      // The query string and hash are read from the address bar when it is time
      // to go, so this doesn't make every page wait on them.
      rest: `${window.location.search}${window.location.hash}`,
      user: signedIn ? { phoneNumberVerified: confirmed } : null,
    });
    if (destination) router.replace(destination);
  }, [pathname, signedIn, confirmed, router]);

  return null;
}
