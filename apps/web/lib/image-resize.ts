import {
  PROFILE_IMAGES,
  describeImageProblem,
  type ProfileImageKind,
} from "@gouplift/shared/organization-images";

/**
 * The size to show a picture at so its longer side is at most `maxSide`, with
 * the same shape. A picture that is already small enough keeps its size.
 */
export function fitWithin(
  width: number,
  height: number,
  maxSide: number,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxSide) return { width, height };
  const scale = maxSide / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, type, quality),
  );
}

/**
 * Makes a picture the person chose ready to upload. A photo from a phone is
 * several megabytes and thousands of pixels wide; a logo is shown at about a
 * hundred, and a banner at about a thousand, so it is made smaller here: it
 * uploads faster on a slow connection, and the page loads faster for everyone.
 * Browser only.
 *
 * A picture that is already small enough is sent as it is. A logo stays a PNG
 * so a clear background stays clear (a JPG only if the PNG is too big); a banner
 * becomes a JPG. Throws a message fit to show the person.
 */
export async function prepareProfileImage(
  file: File,
  kind: ProfileImageKind,
): Promise<File> {
  const { maxBytes, maxSide } = PROFILE_IMAGES[kind];
  const tooBig = describeImageProblem("SIZE", kind);

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    // The browser can't read it. If it is small enough the server may still
    // accept it; if not there is nothing more to try.
    if (file.size <= maxBytes) return file;
    throw new Error(tooBig);
  }

  try {
    const target = fitWithin(bitmap.width, bitmap.height, maxSide);
    const unchanged =
      target.width === bitmap.width && target.height === bitmap.height;
    if (unchanged && file.size <= maxBytes) return file;

    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;
    const context = canvas.getContext("2d");
    if (!context) {
      if (file.size <= maxBytes) return file;
      throw new Error(tooBig);
    }

    const base = file.name.replace(/\.[^.]+$/, "") || kind;
    const candidates =
      kind === "logo"
        ? ([
            ["image/png", "png"],
            ["image/jpeg", "jpg"],
          ] as const)
        : ([["image/jpeg", "jpg"]] as const);

    for (const [type, extension] of candidates) {
      context.clearRect(0, 0, canvas.width, canvas.height);
      if (type === "image/jpeg") {
        // A JPG has no clear background: it would come out black.
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      context.drawImage(bitmap, 0, 0, target.width, target.height);
      const blob = await toBlob(canvas, type, 0.86);
      if (blob && blob.size > 0 && blob.size <= maxBytes) {
        return new File([blob], `${base}.${extension}`, { type });
      }
    }
    throw new Error(tooBig);
  } finally {
    bitmap.close();
  }
}
