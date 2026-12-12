import { cache } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { fetchQuery } from "convex/nextjs";
import { api } from "@gouplift/backend/api";
import { organizationShareCardPath } from "@/lib/organization-share";
import { historyFromActive } from "@gouplift/shared/organization-stats";
import { absoluteUrl } from "@/lib/seo";
import { organizationGraph } from "@/lib/structured-data";
import { shareDescription, shareMetadata } from "@/lib/share";

import { JsonLd } from "@/components/web/json-ld";
import { AboutCard } from "@/components/web/organization/view/about-card";
import { OrganizationFundraisers } from "@/components/web/organization/view/organization-fundraisers";
import { OrganizationHeader } from "@/components/web/organization/view/organization-header";
import { OrganizationPastFundraisers } from "@/components/web/organization/view/organization-past-fundraisers";
import { ReportOrganization } from "@/components/web/organization/view/report-organization";
import { VerificationCard } from "@/components/web/organization/view/verification-card";

type Props = {
  params: Promise<{ slug: string }>;
};

// generateMetadata and the page both need the organization, its running
// fundraisers and its history; cache() makes them share one set of queries per
// request.
const getOrganization = cache(async (slug: string) => {
  const organization = await fetchQuery(
    api.organizations.getPublicOrganization,
    {
      slug,
    },
  );
  if (!organization) return null;
  const [fundraisers, history] = await Promise.all([
    fetchQuery(api.organizations.listOrganizationFundraisers, {
      organizationId: organization._id,
    }),
    // Not there until the server has been updated to send it.
    fetchQuery(api.organizations.getOrganizationHistory, {
      organizationId: organization._id,
    }).catch(() => null),
  ]);
  return {
    organization,
    fundraisers,
    history: history ?? historyFromActive(fundraisers),
  };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;

  const found = await getOrganization(slug);

  if (!found) {
    return {
      title: "Organization Not Found | GoUplift",
      description: "The requested organization could not be found.",
    };
  }
  const { organization, history } = found;

  return shareMetadata({
    path: `/organizations/${encodeURIComponent(organization.slug)}`,
    title: `${organization.name} | GoUplift`,
    // In a link preview the site name is shown next to the title already.
    shareTitle: organization.name,
    description: shareDescription(
      [organization.description],
      `Support and learn more about ${organization.name} on GoUplift.`,
    ),
    // The same wide card as a fundraiser's: its logo, its name and what its
    // fundraisers have raised in all.
    card: organizationShareCardPath(organization, history.totals),
    imageAlt: `${organization.name} on GoUplift`,
  });
}

/**
 * The same colours as the homepage and the profile: a deep green band for who
 * the organization is, then a light green page with white cards.
 *
 * The root layout supplies the page's <main>, so this is a plain div.
 */
export default async function OrganizationPage({ params }: Props) {
  const { slug } = await params;

  const found = await getOrganization(slug);

  if (!found) {
    notFound();
  }
  const { organization, fundraisers, history } = found;

  return (
    <div className="min-h-screen w-full bg-mint">
      {/* Only a verified organization is offered to search engines (see the
          sitemap), and only what its page shows goes in. */}
      {organization.isVerified && (
        <JsonLd
          data={organizationGraph({
            slug: organization.slug,
            name: organization.name,
            description: organization.description,
            logoUrl: organization.logoUrl,
            imageUrl: organization.heroImageUrl,
            isPublicBenefit:
              organization.registration?.organizationType === "PBO",
            registrationNumber:
              organization.registration?.registrationNumber ?? null,
          })}
        />
      )}
      <OrganizationHeader
        organization={organization}
        totals={history.totals}
        partial={history.partial}
        url={absoluteUrl(
          `/organizations/${encodeURIComponent(organization.slug)}`,
        )}
      />

      <div className="px-4 py-8 sm:px-6 sm:py-12">
        <div className="mx-auto max-w-6xl space-y-10">
          {organization.description && (
            <AboutCard description={organization.description} />
          )}
          {/* Left out if the server hasn't been updated to send it yet. */}
          {organization.registration && (
            <VerificationCard registration={organization.registration} />
          )}
          <OrganizationFundraisers
            name={organization.name}
            fundraisers={fundraisers}
          />
          <OrganizationPastFundraisers
            name={organization.name}
            fundraisers={history.past}
            total={history.pastCount}
          />
          <div className="border-t border-primary/15 pt-6">
            <ReportOrganization organizationId={organization._id} />
          </div>
        </div>
      </div>
    </div>
  );
}
