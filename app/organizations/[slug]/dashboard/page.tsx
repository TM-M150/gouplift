import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/web/organization/dashboard/app-sidebar";
import { ChartAreaInteractive } from "@/components/web/organization/dashboard/chart-area-interactive";
import { DashboardHero } from "@/components/web/organization/dashboard/dashboard-hero";
import { DataTable } from "@/components/web/organization/dashboard/data-table";
import { SectionCards } from "@/components/web/organization/dashboard/section-cards";
import { QuietBoundary } from "@/components/web/quiet-boundary";
import { ProfileNudge } from "@/components/web/organization/dashboard/profile-nudge";
import { SiteHeader } from "@/components/web/organization/dashboard/site-header";
import { SuspensionBanner } from "@/components/web/organization/dashboard/suspension-banner";
import { VerificationBanner } from "@/components/web/organization/dashboard/verification-banner";
import { api } from "@/convex/_generated/api";
import { fetchAuthQuery } from "@/lib/auth-server";
import { notFound } from "next/navigation";

interface PageProps {
  params: Promise<{ slug: string }>;
}

export default async function Page({ params }: PageProps) {
  const { slug } = await params;

  // Query using slug instead of id
  const organization = await fetchAuthQuery(
    api.organizations.getOrganizationBySlug,
    { slug },
  );

  if (!organization) {
    notFound();
  }

  return (
    <SidebarProvider
      style={
        {
          "--sidebar-width": "calc(var(--spacing) * 72)",
          "--header-height": "calc(var(--spacing) * 12)",
        } as React.CSSProperties
      }
    >
      <AppSidebar
        variant="inset"
        slug={organization.slug}
        organizationId={organization._id}
        organizationName={organization.name}
      />
      <SidebarInset className="overflow-hidden">
        <SiteHeader title="Dashboard" />
        <div className="flex flex-1 flex-col bg-mint/50">
          <div className="@container/main mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 p-4 md:p-6 lg:p-8">
            <QuietBoundary>
              <SuspensionBanner organizationId={organization._id} />
            </QuietBoundary>
            <DashboardHero
              organizationId={organization._id}
              organizationName={organization.name}
              isVerified={organization.verificationStatus === "VERIFIED"}
            />
            <VerificationBanner
              status={organization.verificationStatus}
              rejectionReason={organization.rejectionReason}
            />
            <QuietBoundary>
              <ProfileNudge slug={organization.slug} />
            </QuietBoundary>
            <SectionCards organizationId={organization._id} />
            <ChartAreaInteractive organizationId={organization._id} />
            <DataTable organizationId={organization._id} />
          </div>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
