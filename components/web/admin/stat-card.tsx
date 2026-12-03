import type { LucideIcon } from "lucide-react";

import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface StatCardProps {
  title: string;
  icon: LucideIcon;
  value?: string; // undefined = still loading
  hint?: string;
}

export function StatCard({ title, icon: Icon, value, hint }: StatCardProps) {
  return (
    <Card className="@container/card h-full gap-4 ring-primary/10">
      <div className="flex items-center gap-3 px-(--card-spacing)">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-mint text-primary">
          <Icon className="size-4" aria-hidden />
        </span>
        <p className="text-sm font-medium text-muted-foreground">{title}</p>
      </div>
      <div className="space-y-1 px-(--card-spacing)">
        {value === undefined ? (
          <Skeleton className="h-9 w-32 bg-primary/10" />
        ) : (
          <>
            <p className="text-2xl font-semibold tracking-tight text-primary tabular-nums @[300px]/card:text-3xl">
              {value}
            </p>
            {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
          </>
        )}
      </div>
    </Card>
  );
}
