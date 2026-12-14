"use client";

import * as React from "react";

/**
 * Asks the browser to check before the page is closed or reloaded, while
 * `active`. The verification form isn't kept anywhere until it is sent (an ID
 * number has no business in the browser's storage), so closing it by mistake
 * loses everything, photos included.
 */
export function useLeaveWarning(active: boolean) {
  React.useEffect(() => {
    if (!active) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [active]);
}
