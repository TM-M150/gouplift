"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";

export interface LegalHeading {
  id: string;
  text: string;
  level: number;
}

/**
 * "On this page" for phones and tablets. The list opens over the text instead
 * of pushing it down, so a tap on a link can't shift the page and land the
 * reader in the wrong place. Wide screens get the always-open list beside the
 * text instead.
 */
export function LegalContents({ headings }: { headings: LegalHeading[] }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const onPointerDown = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  return (
    <div ref={root} className="relative lg:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-12 w-full cursor-pointer items-center justify-between rounded-2xl border bg-card px-4 text-left text-base font-medium text-foreground"
      >
        On this page
        <ChevronDown
          aria-hidden
          className={cn(
            "size-4 shrink-0 text-primary transition-transform",
            open && "rotate-180",
          )}
        />
      </button>
      <nav
        id={panelId}
        aria-label="On this page"
        hidden={!open}
        className="absolute inset-x-0 top-full z-10 mt-2 max-h-[60vh] overflow-y-auto rounded-2xl border bg-card p-2 shadow-lg"
      >
        <ul>
          {headings.map((heading) => (
            <li key={heading.id}>
              <a
                href={`#${heading.id}`}
                onClick={() => setOpen(false)}
                className={cn(
                  "flex min-h-11 items-center rounded-lg px-3 py-1.5 text-sm text-foreground/80 hover:bg-mint active:bg-mint",
                  heading.level === 3 && "pl-6 text-foreground/70",
                )}
              >
                {heading.text}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
