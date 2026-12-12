import { fetchQuery } from "convex/nextjs";
import { api } from "@gouplift/backend/api";
import type { Id } from "@gouplift/backend/dataModel";
import {
  ShareCard,
  SHARE_CARD_PHOTO,
} from "@/components/web/fundraiser/share-card";
import {
  loadPhoto,
  loadSharp,
  shareCardResponse,
} from "@/lib/share-image-server";
import {
  shareCardFigures,
  shareCardKind,
  shareCardTitle,
} from "@gouplift/shared/share-card";

// The picture shown when a link to this fundraiser is shared. See
// packages/shared/src/share-card.ts for what it says, components/web/fundraiser/share-card.tsx
// for how it looks and lib/share-image-server.ts for how it is sent.

async function loadFundraiser(id: string) {
  try {
    return await fetchQuery(api.fundraiser.getFundraiserById, {
      fundraiserId: id as Id<"fundraisers">,
    });
  } catch {
    return null;
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const fundraiser = await loadFundraiser(id);
  // Not there, or not one that anyone may see: the same as the page.
  if (!fundraiser) return new Response("Not found", { status: 404 });

  // Without sharp there is no photo and the card is sent as it is drawn.
  const sharp = await loadSharp();
  const photo = sharp
    ? await loadPhoto(fundraiser.coverImageUrl, SHARE_CARD_PHOTO, sharp)
    : null;

  return shareCardResponse(
    <ShareCard
      title={shareCardTitle(fundraiser.title)}
      kind={shareCardKind(fundraiser)}
      figures={shareCardFigures(fundraiser)}
      visual={photo ? { type: "photo", src: photo } : { type: "brand" }}
    />,
    sharp,
  );
}
