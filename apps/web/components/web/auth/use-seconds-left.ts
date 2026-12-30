"use client";

import { useEffect, useState } from "react";

/**
 * Seconds left until `endsAt` (a time in milliseconds), counting down while
 * there are any. 0 when it has passed, or when it was never set.
 */
export function useSecondsLeft(endsAt: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (endsAt <= Date.now()) return;
    const id = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= endsAt) clearInterval(id);
    }, 500);
    return () => clearInterval(id);
  }, [endsAt]);
  return Math.max(0, Math.ceil((endsAt - now) / 1000));
}
