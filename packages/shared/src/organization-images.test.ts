import { describe, expect, it } from "vitest";
import {
  MAX_SOURCE_IMAGE_BYTES,
  checkProfileImage,
  describeImageProblem,
  validateChosenImage,
} from "./organization-images";

const MB = 1024 * 1024;

describe("what a logo or banner may be", () => {
  it("accepts a JPG, PNG or WebP within its size", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp"]) {
      expect(checkProfileImage({ type, size: MB }, "logo")).toBeNull();
      expect(checkProfileImage({ type, size: MB }, "banner")).toBeNull();
    }
  });

  it("is stricter on the size of a logo than of a banner", () => {
    expect(checkProfileImage({ type: "image/png", size: 3 * MB }, "logo")).toBe(
      "SIZE",
    );
    expect(
      checkProfileImage({ type: "image/png", size: 3 * MB }, "banner"),
    ).toBeNull();
    expect(
      checkProfileImage({ type: "image/png", size: 6 * MB }, "banner"),
    ).toBe("SIZE");
  });

  it("refuses an empty file", () => {
    expect(checkProfileImage({ type: "image/png", size: 0 }, "logo")).toBe(
      "EMPTY",
    );
  });

  it.each([
    "image/svg+xml",
    "image/gif",
    "image/heic",
    "application/pdf",
    "text/html",
    "",
  ])("refuses %j", (type) => {
    expect(checkProfileImage({ type, size: 1000 }, "logo")).toBe("TYPE");
  });

  it("says what is wrong, in words that fit a logo or a banner", () => {
    expect(describeImageProblem("TYPE", "logo")).toBe(
      "The logo must be a JPG, PNG or WebP picture.",
    );
    expect(describeImageProblem("SIZE", "banner")).toBe(
      "The banner is larger than 5 MB.",
    );
    expect(describeImageProblem("EMPTY", "logo")).toMatch(/empty/);
  });
});

describe("a picture someone has just chosen", () => {
  it("may be big, because it is made smaller before it is uploaded", () => {
    expect(
      validateChosenImage({ type: "image/jpeg", size: 9 * MB }, "banner"),
    ).toBeNull();
  });

  it("may not be enormous", () => {
    expect(
      validateChosenImage(
        { type: "image/jpeg", size: MAX_SOURCE_IMAGE_BYTES + 1 },
        "banner",
      ),
    ).toBe("The banner is larger than 25 MB.");
  });

  it("must be a supported kind of picture", () => {
    expect(
      validateChosenImage({ type: "image/svg+xml", size: 100 }, "logo"),
    ).toBe("The logo must be a JPG, PNG or WebP picture.");
  });
});

describe("what a cover photo or profile photo may be", () => {
  it("accepts a JPG, PNG or WebP of up to 5 MB", () => {
    for (const kind of ["cover", "profile"] as const) {
      for (const type of ["image/jpeg", "image/png", "image/webp"]) {
        expect(checkProfileImage({ type, size: 5 * MB }, kind)).toBeNull();
      }
      expect(
        checkProfileImage({ type: "image/jpeg", size: 5 * MB + 1 }, kind),
      ).toBe("SIZE");
    }
  });

  it.each(["image/svg+xml", "image/gif", "application/pdf", "text/html", ""])(
    "refuses %j",
    (type) => {
      expect(checkProfileImage({ type, size: 1000 }, "cover")).toBe("TYPE");
      expect(checkProfileImage({ type, size: 1000 }, "profile")).toBe("TYPE");
    },
  );

  it("refuses an empty file", () => {
    expect(checkProfileImage({ type: "image/jpeg", size: 0 }, "cover")).toBe(
      "EMPTY",
    );
  });

  it("names the picture in what it says", () => {
    expect(describeImageProblem("SIZE", "cover")).toBe(
      "The cover photo is larger than 5 MB.",
    );
    expect(describeImageProblem("TYPE", "profile")).toBe(
      "The profile photo must be a JPG, PNG or WebP picture.",
    );
  });
});
