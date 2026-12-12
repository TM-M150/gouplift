import { fetchQuery } from "convex/nextjs";
import { api } from "@gouplift/backend/api";
import { historyFromActive } from "@gouplift/shared/organization-stats";
import {
  ShareCard,
  SHARE_CARD_BADGE,
  SHARE_CARD_LOGO,
  SHARE_CARD_PHOTO,
  type ShareCardVisual,
} from "@/components/web/fundraiser/share-card";
import {
  organizationShareBlurb,
  organizationShareFigures,
  organizationShareKind,
} from "@/lib/organization-share";
import { shareCardTitle } from "@gouplift/shared/share-card";
import {
  loadLogo,
  loadPhoto,
  loadSharp,
  shareCardResponse,
} from "@/lib/share-image-server";
import { getInitials } from "@gouplift/shared/text";

// The picture shown when a link to this organization is shared. See
// lib/organization-share.ts for what it says, components/web/fundraiser/share-card.tsx
// for how it looks and lib/share-image-server.ts for how it is sent.

async function loadOrganization(slug: string) {
  try {
    const organization = await fetchQuery(
      api.organizations.getPublicOrganization,
      { slug },
    );
    // Not there, or one that isn't shown: the same as the page.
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
    return { organization, history: history ?? historyFromActive(fundraisers) };
  } catch {
    return null;
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const loaded = await loadOrganization(slug);
  if (!loaded) return new Response("Not found", { status: 404 });
  const { organization, history } = loaded;

  // Without sharp there are no pictures: the card is drawn with its initials.
  const sharp = await loadSharp();
  let visual: ShareCardVisual = {
    type: "initials",
    text: getInitials(organization.name),
  };

  if (sharp) {
    // Its banner, when it has a photo for one, with its logo in the corner;
    // otherwise its logo on its own.
    const photo = await loadPhoto(
      organization.heroImageUrl,
      SHARE_CARD_PHOTO,
      sharp,
    );
    if (photo) {
      const badge = await loadLogo(
        organization.logoUrl,
        SHARE_CARD_BADGE.image,
        sharp,
      );
      visual = { type: "photo", src: photo, badge };
    } else {
      const logo = await loadLogo(
        organization.logoUrl,
        SHARE_CARD_LOGO.image,
        sharp,
      );
      if (logo) visual = { type: "logo", src: logo };
    }
  }

  const figures = organizationShareFigures(history.totals);

  return shareCardResponse(
    <ShareCard
      title={shareCardTitle(organization.name)}
      kind={organizationShareKind(organization)}
      figures={figures}
      blurb={figures ? null : organizationShareBlurb(organization)}
      visual={visual}
    />,
    sharp,
  );
}
