"use client";

import { useQuery } from "convex/react";
import { Banknote, Coins, Gift, Heart } from "lucide-react";

import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { formatCount, formatKes } from "@/components/web/admin/format";
import { StatCard } from "@/components/web/admin/stat-card";

export function SectionCards({
  organizationId,
}: {
  organizationId: Id<"organizations">;
}) {
  const stats = useQuery(api.organizations.getOrganizationDashboardStats, {
    organizationId,
  });

  return (
    <section
      aria-label="Totals"
      className="grid grid-cols-1 gap-4 @xl/main:grid-cols-2 @5xl/main:grid-cols-4"
    >
      <StatCard
        title="Total raised"
        icon={Banknote}
        value={stats && formatKes(stats.totalRaised)}
        hint="Net amount received, all fundraisers"
      />
      <StatCard
        title="Active fundraisers"
        icon={Heart}
        value={stats && formatCount(stats.activeFundraisers)}
        hint="Currently collecting"
      />
      <StatCard
        title="Donations"
        icon={Gift}
        value={stats && formatCount(stats.totalDonors)}
        hint="Completed gifts, all fundraisers"
      />
      <StatCard
        title="Average donation"
        icon={Coins}
        value={stats && formatKes(stats.avgDonation)}
        hint="Per completed donation, net"
      />
    </section>
  );
}
