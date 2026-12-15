// What the pictures people upload may be: an organization's logo and banner,
// a fundraiser's cover photo and a person's profile photo. The browser uses this
// to say so before anything is uploaded; the server uses the same rules again on
// what actually reached storage (packages/backend/convex/lib/profileImages.ts),
// so the two can't drift apart.
//
// No SVG: it can carry scripts, and a logo is shown on a page people trust.

export const PROFILE_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;
export const ACCEPTED_IMAGE_INPUT = ".jpg,.jpeg,.png,.webp";

export type ProfileImageKind = "logo" | "banner";

const MB = 1024 * 1024;

export const PROFILE_IMAGES = {
  // A logo is shown small, in a square, so it is stored small.
  logo: { label: "logo", maxBytes: 2 * MB, maxSide: 512 },
  // The banner is cropped wide on a computer and shorter again on a phone.
  banner: { label: "banner", maxBytes: 5 * MB, maxSide: 1600 },
} as const;

// Photos that are not an organization's. The cover photo is shown about two
// thirds as wide as the page, which on a high-resolution screen wants nearly
// 2000 pixels; a profile photo is shown at 128 at the most.
export const PHOTOS = {
  cover: { label: "cover photo", maxBytes: 5 * MB, maxSide: 1920 },
  profile: { label: "profile photo", maxBytes: 5 * MB, maxSide: 512 },
} as const;

export type PhotoKind = keyof typeof PHOTOS;

/** Every kind of picture the server checks. */
export type ImageKind = ProfileImageKind | PhotoKind;

const IMAGE_RULES = { ...PROFILE_IMAGES, ...PHOTOS } as const;

/** A photo straight from a phone camera can be this big: it is made smaller before it is uploaded. */
export const MAX_SOURCE_IMAGE_BYTES = 25 * MB;

export type ImageProblem = "EMPTY" | "TYPE" | "SIZE";

export function checkProfileImage(
  image: { type: string; size: number },
  kind: ImageKind,
  maxBytes: number = IMAGE_RULES[kind].maxBytes,
): ImageProblem | null {
  if (image.size === 0) return "EMPTY";
  if (!(PROFILE_IMAGE_TYPES as readonly string[]).includes(image.type)) {
    return "TYPE";
  }
  if (image.size > maxBytes) return "SIZE";
  return null;
}

export function describeImageProblem(
  problem: ImageProblem,
  kind: ImageKind,
  maxBytes: number = IMAGE_RULES[kind].maxBytes,
): string {
  const label = IMAGE_RULES[kind].label;
  switch (problem) {
    case "EMPTY":
      return `That ${label} is empty. Please choose the right file.`;
    case "TYPE":
      return `The ${label} must be a JPG, PNG or WebP picture.`;
    case "SIZE":
      return `The ${label} is larger than ${Math.round(maxBytes / MB)} MB.`;
  }
}

/** The message to show for a file the person has just chosen, or null when it can be used. */
export function validateChosenImage(
  file: { type: string; size: number },
  kind: ImageKind,
): string | null {
  const problem = checkProfileImage(file, kind, MAX_SOURCE_IMAGE_BYTES);
  return problem
    ? describeImageProblem(problem, kind, MAX_SOURCE_IMAGE_BYTES)
    : null;
}
