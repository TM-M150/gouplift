import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ContourLines } from "@/components/web/auth/contour-lines";

// The page around a long form (the create-fundraiser form, the verification
// form): the questions on the left and, on wide screens, a deep-green panel on
// the right with the same look as the sign-in pages.

/**
 * The questions (children) beside a side panel. The panel is only shown from
 * wide screens up, so anything a phone needs has to be in the questions too.
 */
export function FormShell({
  children,
  preview,
  className,
}: {
  children: ReactNode;
  className?: string;
  /** Left out while the form is loading: the panel is shown empty. */
  preview?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "grid rounded-2xl border bg-card shadow-sm lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]",
        className,
      )}
    >
      {children}
      {/* Not an <aside>: it would be a page landmark inside the page's main one. */}
      <div className="relative hidden rounded-r-2xl bg-sidebar text-sidebar-foreground lg:block">
        <div
          aria-hidden="true"
          className="absolute inset-0 overflow-hidden rounded-r-2xl"
        >
          <ContourLines className="size-full text-sidebar-primary" />
        </div>
        {/* Stays in view while the questions are scrolled. */}
        <div className="sticky top-24 p-8 xl:p-10">{preview}</div>
      </div>
    </div>
  );
}
