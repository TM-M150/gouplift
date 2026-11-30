import { describe, expect, it } from "vitest";
import { fitWithin } from "./image-resize";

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
