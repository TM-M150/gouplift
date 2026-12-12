"use client";

import * as React from "react";
import { Building2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { CardHeading } from "@/components/web/profile/card-heading";
import { cn } from "@/lib/utils";

// Longer than this is folded behind "Read more".
const FOLD_AT = 500;

/** The organization's own description, in a white card. */
export function AboutCard({ description }: { description: string }) {
  const [expanded, setExpanded] = React.useState(false);
  const id = React.useId();
  const long = description.length > FOLD_AT;

  return (
    <Card className="gap-0 ring-primary/10">
      <CardHeading
        icon={Building2}
        title="About the organization"
        description="In their own words"
      />
      <CardContent className="pt-5">
        <p
          id={id}
          className={cn(
            "max-w-3xl break-words leading-relaxed text-primary/80",
            // Folded, the text runs on (a paragraph break would leave the
            // "…" on a line of its own); open, it keeps its paragraphs.
            long && !expanded ? "line-clamp-6" : "whitespace-pre-line",
          )}
        >
          {description}
        </p>
        {long && (
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={id}
            onClick={() => setExpanded((open) => !open)}
            className="mt-3 rounded-sm text-sm font-semibold text-primary underline underline-offset-4 hover:no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            {expanded ? "Show less" : "Read more"}
          </button>
        )}
      </CardContent>
    </Card>
  );
}
