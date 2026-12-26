import { describe, expect, it } from "vitest";
import { donationIdFromParam, showPaystackSwitch } from "./payment-providers";

describe("showPaystackSwitch", () => {
  it("is on for local development and for previews", () => {
    expect(
      showPaystackSwitch({ appEnv: "development", override: undefined }),
    ).toBe(true);
    expect(showPaystackSwitch({ appEnv: "preview", override: undefined })).toBe(
      true,
    );
    expect(showPaystackSwitch({ appEnv: undefined, override: undefined })).toBe(
      true,
    );
  });

  it("is off on the live site, so donors aren't offered an untested option", () => {
    expect(
      showPaystackSwitch({ appEnv: "production", override: undefined }),
    ).toBe(false);
    expect(showPaystackSwitch({ appEnv: "production", override: "" })).toBe(
      false,
    );
    expect(showPaystackSwitch({ appEnv: "production", override: "yes" })).toBe(
      false,
    );
  });

  it("can be turned on for the live site, or off anywhere", () => {
    expect(showPaystackSwitch({ appEnv: "production", override: "true" })).toBe(
      true,
    );
    expect(
      showPaystackSwitch({ appEnv: "production", override: " TRUE " }),
    ).toBe(true);
    expect(
      showPaystackSwitch({ appEnv: "development", override: "false" }),
    ).toBe(false);
  });
});

describe("donationIdFromParam", () => {
  const id = "k17abc9defghjk2m3n4p5q6r7s8t9v0w";

  it("returns the id as it is", () => {
    expect(donationIdFromParam(id)).toBe(id);
  });

  it("drops what Paystack adds after a second question mark", () => {
    expect(donationIdFromParam(`${id}?trxref=gu-1&reference=gu-1`)).toBe(id);
  });

  it("drops anything else that follows the id", () => {
    expect(donationIdFromParam(`${id}&reference=gu-1`)).toBe(id);
    expect(donationIdFromParam(`${id}/`)).toBe(id);
  });

  it("is null for nothing, or for something too short to be an id", () => {
    expect(donationIdFromParam(undefined)).toBeNull();
    expect(donationIdFromParam("")).toBeNull();
    expect(donationIdFromParam("abc")).toBeNull();
    expect(donationIdFromParam("?trxref=abcdefghijklmnop")).toBeNull();
    expect(donationIdFromParam("../etc/passwd")).toBeNull();
  });
});
