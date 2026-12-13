import { describe, expect, it } from "vitest";
import { MAX_SOURCE_IMAGE_BYTES } from "@gouplift/shared/organization-images";
import {
  COVER_PHOTO,
  PROFILE_PHOTO,
  checkChosenPhoto,
  fitWithin,
} from "./image-resize";

const MB = 1024 * 1024;

describe("the size a picture is made", () => {
  it("keeps a picture that is already small enough", () => {
    expect(fitWithin(400, 300, 512)).toEqual({ width: 400, height: 300 });
    expect(fitWithin(512, 512, 512)).toEqual({ width: 512, height: 512 });
  });

  it("brings the longer side down to the limit and keeps the shape", () => {
    expect(fitWithin(4032, 3024, 1600)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 6000, 512)).toEqual({ width: 256, height: 512 });
    expect(fitWithin(1024, 1024, 512)).toEqual({ width: 512, height: 512 });
  });

  it("never makes a side less than one pixel", () => {
    expect(fitWithin(20000, 3, 512)).toEqual({ width: 512, height: 1 });
  });
});

describe("checking a photo the person has just chosen", () => {
  it("accepts a photo straight from a phone, which is made smaller after", () => {
    const phonePhoto = { type: "image/jpeg", size: 6 * MB };
    expect(checkChosenPhoto(phonePhoto, COVER_PHOTO)).toBeNull();
    expect(checkChosenPhoto(phonePhoto, PROFILE_PHOTO)).toBeNull();
  });

  it("accepts any kind of picture the browser may be able to read", () => {
    for (const type of ["image/png", "image/webp", "image/heic", "image/gif"]) {
      expect(checkChosenPhoto({ type, size: MB }, COVER_PHOTO)).toBeNull();
    }
  });

  it("stops at the size a phone photo can reach", () => {
    expect(
      checkChosenPhoto(
        { type: "image/jpeg", size: MAX_SOURCE_IMAGE_BYTES },
        COVER_PHOTO,
      ),
    ).toBeNull();
    expect(
      checkChosenPhoto(
        { type: "image/jpeg", size: MAX_SOURCE_IMAGE_BYTES + 1 },
        COVER_PHOTO,
      ),
    ).toBe("The cover photo is larger than 25 MB.");
    expect(
      checkChosenPhoto(
        { type: "image/jpeg", size: MAX_SOURCE_IMAGE_BYTES + 1 },
        PROFILE_PHOTO,
      ),
    ).toBe("The profile photo is larger than 25 MB.");
  });

  it("refuses something that is not a picture", () => {
    expect(
      checkChosenPhoto({ type: "application/pdf", size: MB }, COVER_PHOTO),
    ).toBe("Please choose an image file.");
    expect(checkChosenPhoto({ type: "", size: MB }, COVER_PHOTO)).toBe(
      "Please choose an image file.",
    );
  });

  it("refuses an empty file", () => {
    expect(checkChosenPhoto({ type: "image/jpeg", size: 0 }, COVER_PHOTO)).toBe(
      "That cover photo is empty. Please choose the right file.",
    );
  });
});

describe("the settings for each kind of photo", () => {
  it("send a picture as it is only when it is also small enough to upload", () => {
    for (const spec of [COVER_PHOTO, PROFILE_PHOTO]) {
      expect(spec.smallEnough).toBeGreaterThan(0);
      expect(spec.smallEnough).toBeLessThanOrEqual(spec.maxBytes);
    }
  });

  it("make a cover sharp on a large screen and a profile photo small", () => {
    // The cover is shown about two thirds as wide as a page, so it needs more
    // than the 1600 pixels of an organization banner; a profile photo is shown
    // at 128 pixels.
    expect(COVER_PHOTO.maxSide).toBeGreaterThan(1600);
    expect(PROFILE_PHOTO.maxSide).toBeGreaterThanOrEqual(256);
    expect(PROFILE_PHOTO.maxSide).toBeLessThan(COVER_PHOTO.maxSide);
  });

  it("keep what the person sees in a message", () => {
    expect(COVER_PHOTO.label).toBe("cover photo");
    expect(PROFILE_PHOTO.label).toBe("profile photo");
  });
});
