/* eslint-disable @next/next/no-img-element -- drawn by Satori (next/og), not a browser: next/image can't run there */
import Logo from "@/components/icons/logo";
import {
  SHARE_CARD_SIZE,
  shareCardTitleSize,
  type ShareCardFigures,
} from "@gouplift/shared/share-card";

// The brand colours, as the hex values Satori needs (the site's own are oklch).
// The bright green is only ever used on the dark green here (7.2:1), and the
// soft green for secondary words on it (10:1).
const FOREST = "#072b19";
const SIGNAL = "#09cc60";
const MINT = "#e9faed";
const SOFT = "#cfe3d7";

/** How much of the card's width the photo takes. */
export const SHARE_CARD_PHOTO = {
  width: 480,
  height: SHARE_CARD_SIZE.height,
} as const;

const RULE = 10;

/** An organization's logo, drawn on a white tile: the tile and the picture in it. */
export const SHARE_CARD_LOGO = { tile: 300, image: 240 } as const;

/** The small logo tile laid over the corner of a photo: the tile and the picture in it. */
export const SHARE_CARD_BADGE = { tile: 136, image: 104 } as const;

/**
 * What fills the card's left side. Every picture is a data address, already
 * cut to the size it is drawn at (SHARE_CARD_PHOTO, SHARE_CARD_LOGO.image,
 * SHARE_CARD_BADGE.image).
 *
 * - `photo`: a photo, with an organization's logo laid over its corner;
 * - `logo`: an organization's logo, on pale green;
 * - `initials`: an organization with no logo, its first letters;
 * - `brand`: the GoUplift logo, for a fundraiser with no photo.
 */
export type ShareCardVisual =
  | { type: "photo"; src: string; badge?: string | null }
  | { type: "logo"; src: string }
  | { type: "initials"; text: string }
  | { type: "brand" };

function Visual({ visual }: { visual: ShareCardVisual }) {
  const { height } = SHARE_CARD_SIZE;

  if (visual.type === "photo") {
    return (
      <div style={{ width: SHARE_CARD_PHOTO.width, height, display: "flex" }}>
        <img
          src={visual.src}
          width={SHARE_CARD_PHOTO.width}
          height={SHARE_CARD_PHOTO.height}
          alt=""
          style={{ objectFit: "cover" }}
        />
        {visual.badge && (
          <div
            style={{
              position: "absolute",
              left: 28,
              bottom: 28,
              width: SHARE_CARD_BADGE.tile,
              height: SHARE_CARD_BADGE.tile,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 30,
              background: "#ffffff",
            }}
          >
            <img
              src={visual.badge}
              width={SHARE_CARD_BADGE.image}
              height={SHARE_CARD_BADGE.image}
              alt=""
            />
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      style={{
        width: SHARE_CARD_PHOTO.width,
        height,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: MINT,
      }}
    >
      {visual.type === "logo" ? (
        <div
          style={{
            width: SHARE_CARD_LOGO.tile,
            height: SHARE_CARD_LOGO.tile,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 64,
            background: "#ffffff",
          }}
        >
          <img
            src={visual.src}
            width={SHARE_CARD_LOGO.image}
            height={SHARE_CARD_LOGO.image}
            alt=""
          />
        </div>
      ) : visual.type === "initials" ? (
        <div
          style={{
            width: SHARE_CARD_LOGO.tile,
            height: SHARE_CARD_LOGO.tile,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 64,
            background: FOREST,
            color: SIGNAL,
            fontSize: 124,
            fontWeight: 700,
            letterSpacing: -2,
          }}
        >
          {visual.text}
        </div>
      ) : (
        <Logo size={240} rx={54} />
      )}
    </div>
  );
}

/**
 * What a link to a fundraiser or an organization looks like in a preview: a
 * picture on the left and, on the dark green beside it, the title, how much has
 * been raised and a progress bar. A preview shows this about 330 pixels wide,
 * so the words are set large and there are few of them.
 *
 * `figures` is null for an organization with nothing to raise money for yet;
 * `blurb` (its own words, kept short) then fills the place of the money.
 */
export function ShareCard({
  title,
  kind,
  figures,
  blurb,
  visual,
}: {
  title: string;
  kind: string;
  figures: ShareCardFigures | null;
  blurb?: string | null;
  visual: ShareCardVisual;
}) {
  const { width, height } = SHARE_CARD_SIZE;

  return (
    <div
      style={{
        width,
        height,
        display: "flex",
        background: FOREST,
        color: "#ffffff",
        fontFamily: "Inter",
      }}
    >
      <Visual visual={visual} />

      <div style={{ width: RULE, height, background: SIGNAL }} />

      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "44px 52px 48px 52px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <Logo size={48} rx={11} />
            <div style={{ fontSize: 32, fontWeight: 700 }}>GoUplift</div>
          </div>
          <div style={{ fontSize: 26, color: SOFT }}>gouplift.africa</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div
            style={{
              // Satori only cuts a title off with "…" (lineClamp) on a block.
              display: "block",
              fontSize: shareCardTitleSize(title),
              fontWeight: 700,
              lineHeight: 1.1,
              letterSpacing: -1,
              lineClamp: 3,
              wordBreak: "break-word",
            }}
          >
            {title}
          </div>
          <div style={{ fontSize: 28, color: SOFT }}>{kind}</div>
        </div>

        {figures ? (
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div
              style={{
                fontSize: 72,
                fontWeight: 700,
                lineHeight: 1.05,
                letterSpacing: -1.5,
                color: SIGNAL,
              }}
            >
              {figures.headline}
            </div>
            <div style={{ fontSize: 30, color: SOFT, marginTop: 4 }}>
              {figures.caption}
            </div>

            <div
              style={{
                display: "flex",
                height: 28,
                marginTop: 20,
                borderRadius: 14,
                background: "rgba(255, 255, 255, 0.18)",
              }}
            >
              <div
                style={{
                  width: `${figures.barPercent}%`,
                  height: 28,
                  borderRadius: 14,
                  background: SIGNAL,
                }}
              />
            </div>

            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                marginTop: 16,
                fontSize: 32,
              }}
            >
              <div style={{ fontWeight: 600 }}>{figures.status}</div>
              {figures.donations && (
                <div style={{ color: SOFT }}>{figures.donations}</div>
              )}
            </div>
          </div>
        ) : (
          <div
            style={{
              display: "block",
              fontSize: 34,
              lineHeight: 1.35,
              color: SOFT,
              lineClamp: 3,
              wordBreak: "break-word",
            }}
          >
            {blurb}
          </div>
        )}
      </div>
    </div>
  );
}
