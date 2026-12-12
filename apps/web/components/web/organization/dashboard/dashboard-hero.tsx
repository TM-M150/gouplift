"use client";

import Link from "next/link";
import { BadgeCheck, Plus } from "lucide-react";

import { authClient } from "@/lib/auth-client";
import { firstName, greeting, today } from "@/components/web/greeting";

/** The welcome band at the top of the dashboard, in the same look as the staff overview. */
export function DashboardHero({
  organizationId,
  organizationName,
  isVerified,
}: {
  organizationId: string;
  organizationName: string;
  isVerified: boolean;
}) {
  const { data: session } = authClient.useSession();
  const now = new Date();
  const who = firstName(session?.user?.name);

  return (
    <section
      aria-labelledby="dashboard-welcome"
      className="flex flex-col gap-6 rounded-3xl bg-primary p-6 text-primary-foreground @2xl/main:flex-row @2xl/main:items-center @2xl/main:justify-between @2xl/main:p-8"
    >
      <div className="min-w-0 space-y-2">
        <p className="text-sm text-primary-foreground/70">{today(now)}</p>
        <h2
          id="dashboard-welcome"
          className="text-2xl font-semibold tracking-tight text-balance @2xl/main:text-3xl"
        >
          {greeting(now)}
          {who && `, ${who}`}
        </h2>
        <p className="max-w-prose text-pretty text-primary-foreground/80 [overflow-wrap:anywhere]">
          Here is how {organizationName} is doing.
        </p>
        {isVerified && (
          <p className="inline-flex w-fit items-center gap-1.5 rounded-full bg-primary-foreground/10 px-3 py-1 text-sm font-medium">
            <BadgeCheck className="size-4 text-secondary" aria-hidden />
            Verified organization
          </p>
        )}
      </div>

      <Link
        href={`/fundraiser-form?organizationId=${organizationId}`}
        className="inline-flex h-11 shrink-0 items-center justify-center gap-2 self-start rounded-full bg-secondary px-5 text-sm font-semibold text-primary outline-none transition-colors hover:bg-secondary/90 focus-visible:ring-2 focus-visible:ring-primary-foreground @2xl/main:self-center"
      >
        <Plus className="size-4" aria-hidden />
        New fundraiser
      </Link>
    </section>
  );
}
