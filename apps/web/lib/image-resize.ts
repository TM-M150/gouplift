import {
  MAX_SOURCE_IMAGE_BYTES,
  PROFILE_IMAGES,
  describeImageProblem,
  type ProfileImageKind,
} from "@gouplift/shared/organization-images";

const MB = 1024 * 1024;

/** A kind of picture that is made smaller in the browser before it is uploaded. */
export type PhotoSpec = {
  /** What to call it in a message: "cover photo". */
  label: string;
  /** The biggest file that may be uploaded. */
  maxBytes: number;
  /** The longest side, in pixels. A picture is never shown larger than this. */
  maxSide: number;
  /**
   * A picture that fits within `maxSide` and is no bigger than this many bytes
   * is sent as it is. A larger one is saved again, smaller.
   */
  smallEnough: number;
};

/**
 * A fundraiser's cover photo. At the top of its page it is shown about two
 * thirds as wide as the page, which on a high-resolution screen wants nearly
 * 2000 pixels, so it is a little larger than an organization banner.
 */
export const COVER_PHOTO: PhotoSpec = {
  label: "cover photo",
  maxBytes: 5 * MB,
  maxSide: 1920,
  smallEnough: 1 * MB,
};

/** A person's profile photo. It is shown at 128 pixels at the most, so 512 is sharp on any screen. */
export const PROFILE_PHOTO: PhotoSpec = {
  label: "profile photo",
  maxBytes: 5 * MB,
  maxSide: 512,
  smallEnough: 200 * 1024,
};

/**
 * The message to show for a file the person has just chosen, or null when it
 * can be used. It may be large: a phone photo is, and is made smaller after.
 */
export function checkChosenPhoto(
  file: { type: string; size: number },
  spec: PhotoSpec,
): string | null {
  if (file.size === 0) {
    return `That ${spec.label} is empty. Please choose the right file.`;
  }
  if (!file.type.startsWith("image/")) return "Please choose an image file.";
  if (file.size > MAX_SOURCE_IMAGE_BYTES) {
    return `The ${spec.label} is larger than ${MAX_SOURCE_IMAGE_BYTES / MB} MB.`;
  }
  return null;
}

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

type Plan = PhotoSpec & {
  /** The message when it can't be made small enough. */
  tooBig: string;
  /** The name to give the new file when the chosen one has none. */
  fallbackName: string;
  /** What to try saving it as, in order: the first that fits is used. */
  candidates: readonly (readonly [type: string, extension: string])[];
};

const JPEG_ONLY = [["image/jpeg", "jpg"]] as const;
const PNG_THEN_JPEG = [
  ["image/png", "png"],
  ["image/jpeg", "jpg"],
] as const;

async function resizeToFit(file: File, plan: Plan): Promise<File> {
  const { maxBytes, maxSide, tooBig } = plan;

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
    if (unchanged && file.size <= plan.smallEnough) return file;

    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;
    const context = canvas.getContext("2d");
    if (!context) {
      if (file.size <= maxBytes) return file;
      throw new Error(tooBig);
    }

    const base = file.name.replace(/\.[^.]+$/, "") || plan.fallbackName;

    for (const [type, extension] of plan.candidates) {
      context.clearRect(0, 0, canvas.width, canvas.height);
      if (type === "image/jpeg") {
        // A JPG has no clear background: it would come out black.
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      context.drawImage(bitmap, 0, 0, target.width, target.height);
      const blob = await toBlob(canvas, type, 0.86);
      if (blob && blob.size > 0 && blob.size <= maxBytes) {
        // Saved again at the same size it can come out larger, when the picture
        // was already well compressed. Then the one the person chose is better.
        if (unchanged && file.size <= maxBytes && blob.size >= file.size) {
          return file;
        }
        return new File([blob], `${base}.${extension}`, { type });
      }
    }
    throw new Error(tooBig);
  } finally {
    bitmap.close();
  }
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
export function prepareProfileImage(
  file: File,
  kind: ProfileImageKind,
): Promise<File> {
  const { maxBytes, maxSide, label } = PROFILE_IMAGES[kind];
  return resizeToFit(file, {
    label,
    maxBytes,
    maxSide,
    smallEnough: maxBytes,
    tooBig: describeImageProblem("SIZE", kind),
    fallbackName: kind,
    candidates: kind === "logo" ? PNG_THEN_JPEG : JPEG_ONLY,
  });
}

/**
 * The same for a photo that is not an organization's logo or banner (a cover
 * photo, a profile photo): small enough to show at its largest, and a JPG
 * unless it was already small. Browser only. Throws a message fit to show the
 * person.
 */
export function preparePhoto(file: File, spec: PhotoSpec): Promise<File> {
  return resizeToFit(file, {
    ...spec,
    tooBig: `The ${spec.label} is larger than ${Math.round(spec.maxBytes / MB)} MB.`,
    fallbackName: "photo",
    candidates: JPEG_ONLY,
  });
}
