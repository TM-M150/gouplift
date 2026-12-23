import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * The queue lists in the admin area are tables, which are too wide for a
 * phone. Each page keeps its table for tablets and up (`hidden sm:block`) and
 * shows the same rows as these cards on a phone: who, a few details, and the
 * action as a full-width button.
 */
export function PhoneRows({ children }: { children: ReactNode }) {
  return (
    <ul className="divide-y overflow-hidden rounded-xl border bg-background sm:hidden">
      {children}
    </ul>
  );
}

export function PhoneRow({
  title,
  details,
  action,
  className,
}: {
  title: ReactNode;
  /** Label and value pairs. A value of null or undefined is left out. */
  details: Array<[label: string, value: ReactNode]>;
  action: ReactNode;
  className?: string;
}) {
  const shown = details.filter(([, value]) => value != null && value !== "");

  return (
    <li className={cn("space-y-3 p-4", className)}>
      <div className="flex flex-wrap items-center gap-2 font-medium text-primary [overflow-wrap:anywhere]">
        {title}
      </div>
      {shown.length > 0 && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          {shown.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="min-w-0 text-right [overflow-wrap:anywhere]">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <div className="flex flex-col [&>*]:w-full">{action}</div>
    </li>
  );
}
