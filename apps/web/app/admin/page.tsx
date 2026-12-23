"use client";

import { useQuery } from "convex/react";
import {
  Activity,
  Banknote,
  Building2,
  ClipboardCheck,
  Flag,
  Globe,
  Heart,
  Percent,
  Users,
  Wallet,
} from "lucide-react";

import { api } from "@gouplift/backend/api";
import {
  AttentionList,
  type AttentionItem,
} from "@/components/web/admin/attention-list";
import { OverviewHero } from "@/components/web/admin/overview-hero";
import { StatCard } from "@/components/web/admin/stat-card";
import { formatCount, formatKes } from "@/components/web/admin/format";
import { PlatformDonationsChart } from "@/components/web/admin/platform-donations-chart";

function SectionHeading({ id, children }: { id: string; children: string }) {
  return (
    <h2 id={id} className="text-lg font-semibold tracking-tight text-primary">
      {children}
    </h2>
  );
}

export default function AdminOverviewPage() {
  const me = useQuery(api.users.getCurrentUser);
  const attention = useQuery(api.admin.getAttentionCounts);
  const totals = useQuery(api.admin.getPlatformTotals);

  const orgs = attention?.orgsAwaitingVerification;
  const changedPages = attention?.organizationPagesChanged;
  const orgsReported = attention?.organizationsReported;
  const reviews = attention?.fundraisersAwaitingReview;
  const reported = attention?.fundraisersReported;
  const alerts = attention?.systemAlerts;

  const queues: AttentionItem[] = [
    {
      title: "System alerts",
      icon: Activity,
      count: alerts,
      urgent: !!alerts && alerts.errors > 0,
      hint:
        alerts &&
        (alerts.errors > 0
          ? `${formatCount(alerts.errors)} need action`
          : alerts.count > 0
            ? "Worth a look, nothing urgent"
            : "Nothing has gone wrong that we know of"),
      href: "/admin/alerts",
    },
    {
      title: "Organizations awaiting verification",
      icon: Building2,
      count: orgs,
      hint: "Documents waiting for review",
      href: "/admin/organizations",
    },
    {
      title: "Changed organization pages",
      icon: Globe,
      count: changedPages,
      hint: "Verified organizations that changed their website, logo or banner",
      href: "/admin/organizations?tab=changed",
    },
    {
      title: "Reported organizations",
      icon: Flag,
      count: orgsReported,
      hint: "People have asked staff to look at an organization's page",
      href: "/admin/organizations?tab=reported",
    },
    {
      title: "Reported fundraisers",
      icon: Flag,
      count: reported,
      hint: "Donors have asked staff to take a look",
      href: "/admin/fundraisers",
    },
    // No href: the Fundraisers page covers reports and suspensions, not
    // approving new fundraisers.
    {
      title: "Fundraisers awaiting review",
      icon: ClipboardCheck,
      count: reviews,
      hint: "Waiting for approval",
    },
  ];

  const waiting = attention && {
    count: queues.reduce((sum, q) => sum + (q.count?.count ?? 0), 0),
    capped: queues.some((q) => q.count?.capped),
    queues: queues.filter((q) => (q.count?.count ?? 0) > 0).length,
    of: queues.length,
  };

  const anyCapped =
    !!totals &&
    [
      totals.users,
      totals.activeFundraisers,
      totals.completedDonations,
      totals.pendingPayouts,
    ].some((t) => t.capped);

  return (
    <div className="mx-auto max-w-6xl space-y-10">
      <OverviewHero name={me?.name} waiting={waiting} />

      <section aria-labelledby="attention-heading" className="space-y-3">
        <SectionHeading id="attention-heading">Needs attention</SectionHeading>
        <AttentionList items={queues} />
      </section>

      <section aria-labelledby="platform-heading" className="space-y-3">
        <SectionHeading id="platform-heading">Platform</SectionHeading>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <StatCard
            title="Gross volume"
            icon={Banknote}
            value={
              totals &&
              formatKes(
                totals.completedDonations.grossVolume,
                totals.completedDonations.capped,
              )
            }
            hint={
              totals &&
              `${formatCount(
                totals.completedDonations.count,
                totals.completedDonations.capped,
              )} completed donations`
            }
          />
          <StatCard
            title="Platform fees"
            icon={Percent}
            value={
              totals &&
              formatKes(
                totals.completedDonations.platformFees,
                totals.completedDonations.capped,
              )
            }
            hint="Earned on completed donations"
          />
          <StatCard
            title="Owed to organizers"
            icon={Wallet}
            value={
              totals &&
              formatKes(
                totals.pendingPayouts.netOwed,
                totals.pendingPayouts.capped,
              )
            }
            hint={
              totals &&
              `${formatCount(
                totals.pendingPayouts.count,
                totals.pendingPayouts.capped,
              )} donations pending payout`
            }
          />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <StatCard
            title="Users"
            icon={Users}
            value={
              totals && formatCount(totals.users.count, totals.users.capped)
            }
          />
          <StatCard
            title="Active fundraisers"
            icon={Heart}
            value={
              totals &&
              formatCount(
                totals.activeFundraisers.count,
                totals.activeFundraisers.capped,
              )
            }
          />
        </div>
        {anyCapped && totals && (
          <p className="text-xs text-muted-foreground">
            A &quot;+&quot; means the count hit its {totals.cap}-record limit,
            so the real figure is higher.
          </p>
        )}
      </section>

      <section aria-label="Donations over time">
        <PlatformDonationsChart />
      </section>
    </div>
  );
}
