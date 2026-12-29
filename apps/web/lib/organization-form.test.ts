import { describe, expect, it } from "vitest";
import {
  answersFocusOrder,
  fieldElementId,
  organizationFormErrors,
} from "./organization-form";

describe("where a problem is shown on the organization form", () => {
  it("files an ordinary field under its name, first message only", () => {
    const errors = organizationFormErrors(
      [
        { path: ["name"], message: "Too short" },
        { path: ["name"], message: "Second thing" },
        { path: ["website"], message: "Not a website" },
      ],
      [],
    );
    expect(errors).toEqual({ name: "Too short", website: "Not a website" });
  });

  it("files a person's problem under their key, not their place in the list", () => {
    // The person at place 1 is "owner-4": the ones above were removed.
    const errors = organizationFormErrors(
      [
        {
          path: ["beneficialOwners", 1, "idNumber"],
          message: "6 to 10 digits",
        },
      ],
      ["owner-1", "owner-4"],
    );
    expect(errors).toEqual({ "owner-4-idNumber": "6 to 10 digits" });
  });

  it("files a problem with the list as a whole under the list", () => {
    const errors = organizationFormErrors(
      [{ path: ["beneficialOwners"], message: "Shares add up to over 100%" }],
      ["owner-1"],
    );
    expect(errors).toEqual({ beneficialOwners: "Shares add up to over 100%" });
  });

  it("holds back the list's problem while a person's own fields are wrong", () => {
    const errors = organizationFormErrors(
      [
        {
          path: ["beneficialOwners"],
          message: "Someone who owns it holds 10% to 100%.",
        },
        {
          path: ["beneficialOwners", 0, "fullName"],
          message: "Enter the name",
        },
      ],
      ["owner-1"],
    );
    expect(errors).toEqual({ "owner-1-fullName": "Enter the name" });
  });

  it("does not lose a problem with a person who is no longer there", () => {
    const errors = organizationFormErrors(
      [{ path: ["beneficialOwners", 3, "fullName"], message: "Name" }],
      ["owner-1"],
    );
    expect(errors).toEqual({ beneficialOwners: "Name" });
  });
});

describe("the order the answers step is checked in", () => {
  it("puts each person's fields where that person is on the page", () => {
    const order = answersFocusOrder(["owner-1", "owner-2"]);
    expect(order.indexOf("beneficialOwners")).toBeLessThan(
      order.indexOf("owner-1-fullName"),
    );
    expect(order.indexOf("owner-1-pepDeclared")).toBeLessThan(
      order.indexOf("owner-2-fullName"),
    );
    // The question about senior public positions is asked after the people.
    expect(order.indexOf("owner-2-pepDeclared")).toBeLessThan(
      order.indexOf("pepDeclared"),
    );
    expect(order.at(-1)).toBe("prohibitedActivitiesAcknowledged");
  });
});

describe("the id a problem points at", () => {
  it("is the field's own id for the organization and the person's for a person", () => {
    expect(fieldElementId("registrationNumber")).toBe("org-registrationNumber");
    expect(fieldElementId("owner-2-idNumber")).toBe("owner-2-idNumber");
  });
});
