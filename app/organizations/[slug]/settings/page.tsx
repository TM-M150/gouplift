import { notFound } from "next/navigation";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/web/organization/dashboard/app-sidebar";
import { SiteHeader } from "@/components/web/organization/dashboard/site-header";
import { QuietBoundary } from "@/components/web/quiet-boundary";
import { OrganizationProfileForm } from "@/components/web/organization/profile/organization-profile-form";
import { api } from "@/convex/_generated/api";
import { fetchAuthQuery } from "@/lib/auth-server";

interface PageProps {
  params: Promise<{ slug: string }>;
}

export const metadata = { title: "Public profile" };

// Members of the organization only (anyone else gets the not-found page).
// Whether this member may edit is decided by the backend, which the form asks.
export default async function Page({ params }: PageProps) {
  const { slug } = await params;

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
      <SidebarInset>
        <SiteHeader title="Public profile" />
        <div className="flex flex-1 flex-col px-4 py-4 md:py-6 lg:px-6">
          <QuietBoundary
            fallback={
              <p className="mx-auto w-full max-w-3xl text-sm text-muted-foreground">
                The profile editor isn&apos;t available right now. Please try
                again in a few minutes.
              </p>
            }
          >
            <OrganizationProfileForm slug={organization.slug} />
          </QuietBoundary>
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}
