import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import type { ReactElement } from "react";
import { canOptimizeImage } from "./share";
import { SHARE_CARD_SIZE } from "@gouplift/shared/share-card";

// What the routes that draw a share card (a fundraiser's, an organization's)
// have in common: the fonts, fetching and cutting a picture, and sending the
// card back as a picture small enough for WhatsApp. Server only.
//
// The card is served as a JPEG, not the PNG the drawing produces: WhatsApp
// shows no picture at all when it is much over a few hundred kilobytes, and a
// PNG of a photograph is several times that.

type Sharp = typeof import("sharp").default;

const FONTS = [
  ["inter-latin-400-normal.woff", 400],
  ["inter-latin-600-normal.woff", 600],
  ["inter-latin-700-normal.woff", 700],
] as const;

const FOREST = "#072b19";

// A picture bigger than this is left out rather than loaded into memory.
const MAX_PICTURE_BYTES = 12 * 1024 * 1024;
const PICTURE_TIMEOUT_MS = 5000;

// The address has what the card shows in it, so a new total is a new address
// and a long cache is safe.
const CACHE =
  "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400";

let fonts: ReturnType<typeof readFonts> | undefined;

function readFonts() {
  return Promise.all(
    FONTS.map(async ([file, weight]) => ({
      name: "Inter",
      weight,
      style: "normal" as const,
      data: await readFile(join(process.cwd(), "assets/fonts", file)),
    })),
  ).catch(() => []); // without them the card is set in the default font
}

/** `sharp`, or null where it can't be loaded: the card is then drawn without pictures. */
export async function loadSharp(): Promise<Sharp | null> {
  try {
    return (await import("sharp")).default;
  } catch {
    return null;
  }
}

async function fetchPicture(src: string | null | undefined) {
  if (!src || !canOptimizeImage(src)) return null;
  try {
    const response = await fetch(src, {
      signal: AbortSignal.timeout(PICTURE_TIMEOUT_MS),
    });
    if (!response.ok) return null;
    const declared = Number(response.headers.get("content-length") ?? 0);
    if (declared > MAX_PICTURE_BYTES) return null;
    const original = Buffer.from(await response.arrayBuffer());
    return original.byteLength > MAX_PICTURE_BYTES ? null : original;
  } catch {
    return null;
  }
}

/**
 * A photo, cut to `width` by `height` (the part that matters most is kept) and
 * as a data address for the drawing, or null when there is none or it can't be
 * used: a picture from a host we don't serve images from, too big, slow, or
 * not an image.
 */
export async function loadPhoto(
  src: string | null | undefined,
  size: { width: number; height: number },
  sharp: Sharp,
): Promise<string | null> {
  const original = await fetchPicture(src);
  if (!original) return null;
  try {
    const cut = await sharp(original)
      .rotate()
      .resize(size.width, size.height, { fit: "cover", position: "attention" })
      .jpeg({ quality: 82 })
      .toBuffer();
    return `data:image/jpeg;base64,${cut.toString("base64")}`;
  } catch {
    return null;
  }
}

/**
 * A logo, fitted whole inside a `side` square (never cropped, never stretched)
 * and as a data address for the drawing, or null as for loadPhoto. It stays a
 * PNG so a logo with a clear background keeps it.
 */
export async function loadLogo(
  src: string | null | undefined,
  side: number,
  sharp: Sharp,
): Promise<string | null> {
  const original = await fetchPicture(src);
  if (!original) return null;
  try {
    const fitted = await sharp(original)
      .rotate()
      .resize(side, side, {
        fit: "contain",
        background: { r: 255, g: 255, b: 255, alpha: 0 },
      })
      .png()
      .toBuffer();
    return `data:image/png;base64,${fitted.toString("base64")}`;
  } catch {
    return null;
  }
}

/** Draws the card and sends it as a JPEG (a PNG if that can't be made). */
export async function shareCardResponse(
  card: ReactElement,
  sharp: Sharp | null,
): Promise<Response> {
  fonts ??= readFonts();
  const drawn = new ImageResponse(card, {
    ...SHARE_CARD_SIZE,
    fonts: await fonts,
  });
  const png = Buffer.from(await drawn.arrayBuffer());

  if (sharp) {
    try {
      const jpeg = await sharp(png)
        .flatten({ background: FOREST })
        .jpeg({ quality: 86, chromaSubsampling: "4:4:4", mozjpeg: true })
        .toBuffer();
      return new Response(new Uint8Array(jpeg), {
        headers: { "Content-Type": "image/jpeg", "Cache-Control": CACHE },
      });
    } catch {
      // Send the PNG instead.
    }
  }
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png", "Cache-Control": CACHE },
  });
}
