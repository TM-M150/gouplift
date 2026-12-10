import { describe, expect, it } from "vitest";
import {
  COUNTY_MESSAGE,
  KENYA_COUNTIES,
  KENYA_COUNTIES_A_TO_Z,
  countyProblem,
  isKenyaCounty,
} from "./kenya-counties";

describe("the county list", () => {
  it("has Kenya's 47 counties, each once", () => {
    expect(KENYA_COUNTIES).toHaveLength(47);
    expect(new Set(KENYA_COUNTIES).size).toBe(47);
  });

  it("is available A to Z with nothing lost", () => {
    expect(KENYA_COUNTIES_A_TO_Z).toHaveLength(47);
    expect([...KENYA_COUNTIES_A_TO_Z].sort()).toEqual(
      [...KENYA_COUNTIES].sort(),
    );
    expect(KENYA_COUNTIES_A_TO_Z[0]).toBe("Baringo");
    expect(KENYA_COUNTIES_A_TO_Z.at(-1)).toBe("West Pokot");
    for (let i = 1; i < KENYA_COUNTIES_A_TO_Z.length; i++) {
      expect(
        KENYA_COUNTIES_A_TO_Z[i - 1].localeCompare(
          KENYA_COUNTIES_A_TO_Z[i],
          "en",
        ),
      ).toBeLessThan(0);
    }
  });
});

describe("isKenyaCounty", () => {
  it("accepts every county exactly as listed", () => {
    for (const county of KENYA_COUNTIES)
      expect(isKenyaCounty(county)).toBe(true);
  });

  it("turns away anything else", () => {
    for (const other of [
      "nairobi",
      "Nairobi ",
      "Nairobi, Kenya",
      "Kilimani",
      "",
      undefined,
      null,
      47,
    ]) {
      expect(isKenyaCounty(other)).toBe(false);
    }
  });
});

describe("countyProblem", () => {
  it("is fine when there is nothing to check", () => {
    expect(countyProblem(undefined)).toBeNull();
    expect(countyProblem("")).toBeNull();
  });

  it("is fine for a county", () => {
    expect(countyProblem("Kisumu")).toBeNull();
    expect(countyProblem("Kisumu", "Kilimani")).toBeNull();
  });

  it("turns away a place that is not a county", () => {
    expect(countyProblem("Kilimani")).toBe(COUNTY_MESSAGE);
    expect(countyProblem("Kilimani", "Westlands")).toBe(COUNTY_MESSAGE);
    expect(countyProblem("Kilimani", null)).toBe(COUNTY_MESSAGE);
  });

  it("lets an older fundraiser keep the place it already has", () => {
    expect(countyProblem("Kilimani", "Kilimani")).toBeNull();
  });
});
