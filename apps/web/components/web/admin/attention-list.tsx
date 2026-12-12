import Link from "next/link";
import { Check, ChevronRight, type LucideIcon } from "lucide-react";

import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { formatCount } from "./format";

export interface AttentionItem {
  title: string;
  icon: LucideIcon;
  /** undefined = still loading */
  count?: { count: number; capped: boolean };
  hint?: string;
  /** Turns the count red: something has failed rather than just waiting. */
  urgent?: boolean;
  /** The row becomes a link when set. */
  href?: string;
}

function CountPill({ item }: { item: AttentionItem }) {
  if (!item.count) return <Skeleton className="h-7 w-12 bg-primary/10" />;

  const { count, capped } = item.count;
  if (count === 0) {
    return (
      <span className="inline-flex h-7 min-w-12 items-center justify-center gap-1 rounded-full bg-mint px-3 text-sm font-semibold text-primary tabular-nums">
        <Check className="size-3.5" aria-hidden />0
      </span>
    );
  }
  return (
    <span
      className={cn(
        "inline-flex h-7 min-w-12 items-center justify-center rounded-full px-3 text-sm font-semibold tabular-nums",
        item.urgent
          ? "bg-red-100 text-red-900 ring-1 ring-red-300"
          : "bg-amber-100 text-amber-900 ring-1 ring-amber-300",
      )}
    >
      {formatCount(count, capped)}
    </span>
  );
}

function Row({ item }: { item: AttentionItem }) {
  const Icon = item.icon;
  const content = (
    <>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-mint text-primary">
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-primary">{item.title}</span>
        {item.hint && (
          <span className="block text-sm text-muted-foreground">
            {item.hint}
          </span>
        )}
      </span>
      <span className="sr-only">Waiting:</span>
      <CountPill item={item} />
      {/* Keeps the counts lined up whether or not the row is a link. */}
      <ChevronRight
        aria-hidden
        className={cn(
          "size-4 shrink-0 text-primary/50",
          !item.href && "invisible",
        )}
      />
    </>
  );

  const base = "flex items-center gap-3 px-4 py-3.5 sm:gap-4 sm:px-5";
  return item.href ? (
    <Link
      href={item.href}
      className={cn(
        base,
        "outline-none transition-colors hover:bg-mint/60 focus-visible:bg-mint/60 focus-visible:ring-2 focus-visible:ring-primary/40 focus-visible:ring-inset",
      )}
    >
      {content}
    </Link>
  ) : (
    <div className={base}>{content}</div>
  );
}

/** The queues staff work through, in one list so the counts can be compared. */
export function AttentionList({ items }: { items: AttentionItem[] }) {
  return (
    <ul className="divide-y divide-primary/10 overflow-hidden rounded-3xl bg-card shadow-sm ring-1 ring-primary/10">
      {items.map((item) => (
        <li key={item.title}>
          <Row item={item} />
        </li>
      ))}
    </ul>
  );
}
