import { describe, expect, it } from "vitest";
import {
  MAX_EXPECTED_AMOUNT_KES,
  kycIdentityDetailsSchema,
  kycMoneyDetailsSchema,
  kycTier1DetailsSchema,
} from "./kyc";

// What a person types on the first step, and on the second.
const identity = {
  legalName: "  Wanjiru Kamau ",
  idType: "NATIONAL_ID",
  idNumber: "12 345-678",
  phoneNumber: "0712 345 678",
  residenceCountry: "ke",
};
const money = {
  campaignPurpose: "Hospital bills for my mother's surgery.",
  expectedAmountKes: 50_000,
  expectedTimeline: "ONE_TO_3_MONTHS",
  pepDeclared: false,
  prohibitedActivitiesAcknowledged: true,
};

function firstMessageFor(
  result: {
    success: boolean;
    error?: { issues: { path: PropertyKey[]; message: string }[] };
  },
  field: string,
) {
  return result.error?.issues.find((issue) => issue.path[0] === field)?.message;
}

describe("the Level 1 details", () => {
  it("are accepted, and come out tidied, when the two steps are put together", () => {
    const result = kycTier1DetailsSchema.safeParse({ ...identity, ...money });
    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({
      legalName: "Wanjiru Kamau",
      idNumber: "12345678",
      phoneNumber: "+254712345678",
      residenceCountry: "KE",
    });
  });

  it("give the same answer from the two steps as from the whole", () => {
    const first = kycIdentityDetailsSchema.safeParse(identity);
    const second = kycMoneyDetailsSchema.safeParse(money);
    const whole = kycTier1DetailsSchema.safeParse({ ...identity, ...money });
    expect(first.success && second.success).toBe(true);
    expect({ ...first.data, ...second.data }).toEqual(whole.data);
  });

  it("report a badly typed ID number on the first step by itself", () => {
    // The second step is empty here. The first must not wait for it.
    const result = kycIdentityDetailsSchema.safeParse({
      ...identity,
      idNumber: "123",
    });
    expect(firstMessageFor(result, "idNumber")).toBe(
      "A National ID number is 6 to 10 digits",
    );
  });

  it("report a passport number that is too short", () => {
    const result = kycIdentityDetailsSchema.safeParse({
      ...identity,
      idType: "PASSPORT",
      idNumber: "A1",
    });
    expect(firstMessageFor(result, "idNumber")).toBe(
      "Check your passport number",
    );
  });

  it("refuse a mobile number that is not Kenyan", () => {
    const result = kycIdentityDetailsSchema.safeParse({
      ...identity,
      phoneNumber: "+44 7700 900123",
    });
    expect(firstMessageFor(result, "phoneNumber")).toMatch(
      /Kenyan mobile number/,
    );
  });

  it("need who the person is and what their role is, when they hold a public position", () => {
    const missing = kycMoneyDetailsSchema.safeParse({
      ...money,
      pepDeclared: true,
    });
    expect(firstMessageFor(missing, "pepDetails")).toMatch(/who it is/);

    const given = kycMoneyDetailsSchema.safeParse({
      ...money,
      pepDeclared: true,
      pepDetails: "My uncle, a senior judge",
    });
    expect(given.success).toBe(true);
  });

  it("report each unanswered question on the second step", () => {
    const result = kycMoneyDetailsSchema.safeParse({});
    const fields = new Set(result.error?.issues.map((issue) => issue.path[0]));
    expect(fields).toEqual(
      new Set([
        "campaignPurpose",
        "expectedAmountKes",
        "expectedTimeline",
        "pepDeclared",
        "prohibitedActivitiesAcknowledged",
      ]),
    );
  });

  it("do not accept an amount that is not a whole number of shillings, or is too large", () => {
    expect(
      firstMessageFor(
        kycMoneyDetailsSchema.safeParse({ ...money, expectedAmountKes: 10.5 }),
        "expectedAmountKes",
      ),
    ).toBe("Enter a whole number of shillings");
    expect(
      firstMessageFor(
        kycMoneyDetailsSchema.safeParse({
          ...money,
          expectedAmountKes: MAX_EXPECTED_AMOUNT_KES + 1,
        }),
        "expectedAmountKes",
      ),
    ).toBe("That amount is too large");
    expect(
      firstMessageFor(
        kycMoneyDetailsSchema.safeParse({
          ...money,
          expectedAmountKes: Number.NaN,
        }),
        "expectedAmountKes",
      ),
    ).toBe("Enter how much you expect to raise");
  });

  it("report a badly typed ID number even while the phone number is wrong too", () => {
    const result = kycIdentityDetailsSchema.safeParse({
      ...identity,
      idNumber: "123",
      phoneNumber: "0812",
    });
    expect(firstMessageFor(result, "idNumber")).toBe(
      "A National ID number is 6 to 10 digits",
    );
    expect(firstMessageFor(result, "phoneNumber")).toMatch(/Kenyan mobile/);
  });

  it("ask for the public position's details even while other questions are unanswered", () => {
    // Nothing else on the step is filled in, and the details are still asked for.
    const result = kycMoneyDetailsSchema.safeParse({ pepDeclared: true });
    expect(firstMessageFor(result, "pepDetails")).toMatch(/who it is/);
    expect(firstMessageFor(result, "campaignPurpose")).toBeDefined();
  });

  it("do not ask for details when the public position question is unanswered", () => {
    const result = kycMoneyDetailsSchema.safeParse({});
    expect(firstMessageFor(result, "pepDeclared")).toBeDefined();
    expect(firstMessageFor(result, "pepDetails")).toBeUndefined();
  });

  it("do not report an ID number twice when it is empty", () => {
    const result = kycIdentityDetailsSchema.safeParse({
      ...identity,
      idNumber: "",
    });
    const forId = result.error?.issues.filter(
      (issue) => issue.path[0] === "idNumber",
    );
    expect(forId).toHaveLength(1);
  });

  it("still report the ID problem when the whole is checked with the other step empty", () => {
    // What the server sees if someone skips the form and calls it directly.
    const result = kycTier1DetailsSchema.safeParse({
      ...identity,
      ...money,
      idNumber: "12",
    });
    expect(firstMessageFor(result, "idNumber")).toBe(
      "A National ID number is 6 to 10 digits",
    );
  });
});
