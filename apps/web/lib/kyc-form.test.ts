import { describe, expect, it } from "vitest";
import {
  fieldErrors,
  firstWithError,
  groupDigits,
  parseAmount,
} from "./kyc-form";

describe("an amount typed in a box", () => {
  it.each([
    ["50000", 50000],
    ["50,000", 50000],
    [" 1 000 000 ", 1000000],
    ["2,500.50", 2500.5],
  ])("%j is %d", (typed, amount) => {
    expect(parseAmount(typed)).toBe(amount);
  });

  it.each(["", "   ", "abc", "KES 50,000", "1e3", "0x10", "-5", "50k", "."])(
    "%j is not a number",
    (typed) => {
      expect(parseAmount(typed)).toBeNaN();
    },
  );
});

describe("an amount with its thousands separated", () => {
  it.each([
    [0, "0"],
    [999, "999"],
    [1000, "1,000"],
    [50000, "50,000"],
    [1234567, "1,234,567"],
  ])("%d is %j", (amount, text) => {
    expect(groupDigits(amount)).toBe(text);
  });
});

describe("the messages for a form's fields", () => {
  const issues = [
    { path: ["idNumber"], message: "Enter your ID number" },
    { path: ["idNumber"], message: "A second thing wrong" },
    { path: ["phoneNumber"], message: "Enter a Kenyan mobile number" },
    { path: [], message: "Not about any one field" },
  ];

  it("keep the first message for each field", () => {
    expect(fieldErrors(issues)).toEqual({
      idNumber: "Enter your ID number",
      phoneNumber: "Enter a Kenyan mobile number",
    });
  });

  it("name the first field, in the order they are on the page, that has one", () => {
    const errors = fieldErrors(issues);
    expect(
      firstWithError(errors, ["legalName", "phoneNumber", "idNumber"]),
    ).toBe("phoneNumber");
    expect(firstWithError(errors, ["legalName"])).toBeNull();
  });
});
