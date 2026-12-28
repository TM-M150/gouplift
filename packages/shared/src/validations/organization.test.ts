import { describe, expect, it } from "vitest";
import {
  organizationAnswersSchema,
  organizationBasicsSchema,
  organizationDetailsSchema,
} from "./organization";

// What a person types on the first step, and on the second.
const basics = {
  name: "  Nakuru Youth Trust ",
  organizationType: "TRUST",
  registrationNumber: "IT/1234/2020",
  description: "",
  website: "",
  contactEmail: "",
  contactPhone: "",
};
const owner = {
  fullName: "Wanjiru Kamau",
  idType: "NATIONAL_ID",
  idNumber: "12 345-678",
  basis: "SENIOR_MANAGING_OFFICIAL",
  residenceCountry: "ke",
  pepDeclared: false,
};
const answers = {
  registeredCountry: "ke",
  expectedAmountKes: 500_000,
  expectedTimeline: "ONE_TO_3_MONTHS",
  beneficialOwners: [owner],
  pepDeclared: false,
  prohibitedActivitiesAcknowledged: true,
};

function issuesFor(
  result: {
    success: boolean;
    error?: { issues: { path: PropertyKey[]; message: string }[] };
  },
  field: string,
) {
  return (result.error?.issues ?? []).filter(
    (issue) => issue.path[0] === field,
  );
}

describe("the organization's details", () => {
  it("are accepted, and come out tidied, when the two steps are put together", () => {
    const result = organizationDetailsSchema.safeParse({
      ...basics,
      ...answers,
    });
    expect(result.success).toBe(true);
    expect(result.data).toMatchObject({
      name: "Nakuru Youth Trust",
      registeredCountry: "KE",
    });
    expect(result.data?.beneficialOwners[0]?.idNumber).toBe("12345678");
  });

  it("give the same answer from the two steps as from the whole", () => {
    const first = organizationBasicsSchema.safeParse(basics);
    const second = organizationAnswersSchema.safeParse(answers);
    const whole = organizationDetailsSchema.safeParse({
      ...basics,
      ...answers,
    });
    expect(first.success && second.success).toBe(true);
    expect({ ...first.data, ...second.data }).toEqual(whole.data);
  });

  it("report the first step's problems without waiting for the second", () => {
    // The answers are empty here. Step one must only be about step one.
    const result = organizationBasicsSchema.safeParse({
      ...basics,
      name: "A",
      website: "example.org",
    });
    expect(issuesFor(result, "name")).toHaveLength(1);
    expect(issuesFor(result, "website")).toHaveLength(1);
    expect(issuesFor(result, "expectedAmountKes")).toHaveLength(0);
  });

  it("report the second step's problems without waiting for the first", () => {
    const result = organizationAnswersSchema.safeParse({
      ...answers,
      expectedAmountKes: Number.NaN,
    });
    expect(issuesFor(result, "expectedAmountKes")).toHaveLength(1);
    expect(issuesFor(result, "name")).toHaveLength(0);
  });

  it("ask for who it is when the answer about a public position is yes", () => {
    const result = organizationAnswersSchema.safeParse({
      ...answers,
      pepDeclared: true,
      pepDetails: "",
    });
    expect(issuesFor(result, "pepDetails")[0]?.message).toMatch(
      /who it is and what their role is/,
    );
  });

  it("say so, in the same breath, when that and another answer are both wrong", () => {
    // A check across fields used to wait until every other field was fine.
    const result = organizationAnswersSchema.safeParse({
      ...answers,
      expectedAmountKes: Number.NaN,
      pepDeclared: true,
      pepDetails: "",
    });
    expect(issuesFor(result, "expectedAmountKes")).toHaveLength(1);
    expect(issuesFor(result, "pepDetails")).toHaveLength(1);
  });

  it("refuse a no when one of the owners holds a public position", () => {
    const result = organizationAnswersSchema.safeParse({
      ...answers,
      pepDeclared: false,
      beneficialOwners: [{ ...owner, pepDeclared: true }],
    });
    expect(issuesFor(result, "pepDeclared")[0]?.message).toMatch(
      /answer yes here/,
    );
  });

  it("refuse the same checks when they arrive as the whole", () => {
    const result = organizationDetailsSchema.safeParse({
      ...basics,
      ...answers,
      pepDeclared: true,
      pepDetails: "",
    });
    expect(result.success).toBe(false);
    expect(issuesFor(result, "pepDetails")).toHaveLength(1);
  });

  it("refuse an unticked confirmation", () => {
    const result = organizationAnswersSchema.safeParse({
      ...answers,
      prohibitedActivitiesAcknowledged: undefined,
    });
    expect(issuesFor(result, "prohibitedActivitiesAcknowledged")).toHaveLength(
      1,
    );
  });

  it("file a problem with one of the people under that person's place in the list", () => {
    const result = organizationAnswersSchema.safeParse({
      ...answers,
      beneficialOwners: [owner, { ...owner, fullName: "A", idNumber: "9" }],
    });
    const paths = (result.error?.issues ?? []).map((issue) =>
      issue.path.join("."),
    );
    expect(paths).toContain("beneficialOwners.1.fullName");
    expect(paths).toContain("beneficialOwners.1.idNumber");
  });
});
