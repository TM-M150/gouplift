import { Skeleton } from "@/components/ui/skeleton";
import { formatCount } from "./format";

const TIME_ZONE = "Africa/Nairobi";

function greeting(now: Date) {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: TIME_ZONE,
    }).format(now),
  );
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function today(now: Date) {
  return new Intl.DateTimeFormat("en-KE", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: TIME_ZONE,
  }).format(now);
}

function firstName(name?: string) {
  return name?.trim().split(/\s+/)[0] ?? "";
}

interface OverviewHeroProps {
  name?: string;
  /** undefined = still loading */
  waiting?: { count: number; capped: boolean; queues: number; of: number };
}

export function OverviewHero({ name, waiting }: OverviewHeroProps) {
  const now = new Date();
  const who = firstName(name);

  return (
    <section
      aria-labelledby="overview-title"
      className="flex flex-col gap-6 rounded-3xl bg-primary p-6 text-primary-foreground sm:flex-row sm:items-center sm:justify-between sm:p-8"
    >
      <div className="min-w-0 space-y-2">
        <p className="text-sm text-primary-foreground/70">{today(now)}</p>
        <h1
          id="overview-title"
          className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl"
        >
          {greeting(now)}
          {who && `, ${who}`}
        </h1>
        <p className="max-w-prose text-pretty text-primary-foreground/80">
          {waiting === undefined
            ? "Checking what is waiting for staff…"
            : waiting.count === 0
              ? "Nothing is waiting for staff right now."
              : `${waiting.queues} of ${waiting.of} queues have something waiting.`}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-4 rounded-2xl bg-secondary px-5 py-4 text-primary sm:min-w-44 sm:flex-col sm:items-start sm:gap-1">
        {waiting === undefined ? (
          <Skeleton className="h-10 w-16 bg-primary/15" />
        ) : (
          <p className="text-4xl leading-none font-semibold tracking-tight tabular-nums sm:text-5xl">
            {formatCount(waiting.count, waiting.capped)}
          </p>
        )}
        <p className="text-sm font-medium">waiting for staff</p>
      </div>
    </section>
  );
}
