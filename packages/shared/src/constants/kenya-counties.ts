// Kenya's 47 counties, in the standard official ordering.
export const KENYA_COUNTIES = [
  "Mombasa",
  "Kwale",
  "Kilifi",
  "Tana River",
  "Lamu",
  "Taita-Taveta",
  "Garissa",
  "Wajir",
  "Mandera",
  "Marsabit",
  "Isiolo",
  "Meru",
  "Tharaka-Nithi",
  "Embu",
  "Kitui",
  "Machakos",
  "Makueni",
  "Nyandarua",
  "Nyeri",
  "Kirinyaga",
  "Murang'a",
  "Kiambu",
  "Turkana",
  "West Pokot",
  "Samburu",
  "Trans Nzoia",
  "Uasin Gishu",
  "Elgeyo-Marakwet",
  "Nandi",
  "Baringo",
  "Laikipia",
  "Nakuru",
  "Narok",
  "Kajiado",
  "Kericho",
  "Bomet",
  "Kakamega",
  "Vihiga",
  "Bungoma",
  "Busia",
  "Siaya",
  "Kisumu",
  "Homa Bay",
  "Migori",
  "Kisii",
  "Nyamira",
  "Nairobi",
] as const;

export type KenyaCounty = (typeof KENYA_COUNTIES)[number];

/** The same counties, A to Z, for lists people pick from. */
export const KENYA_COUNTIES_A_TO_Z: readonly KenyaCounty[] = [
  ...KENYA_COUNTIES,
].sort((a, b) => a.localeCompare(b, "en"));

/** Whether `value` is exactly one of the 47 counties, spelt as in the list. */
export function isKenyaCounty(value: unknown): value is KenyaCounty {
  return (
    typeof value === "string" &&
    (KENYA_COUNTIES as readonly string[]).includes(value)
  );
}

export const COUNTY_MESSAGE = "Choose a county from the list.";

/**
 * What is wrong with a fundraiser's county, or null when it is fine. A county
 * has to come from the list. The one exception is a place that is already
 * saved on the fundraiser (older fundraisers let people type any place): it
 * can stay as it is, so changing something else doesn't force a new answer.
 */
export function countyProblem(
  next: string | undefined,
  saved?: string | null,
): string | null {
  if (!next) return null;
  if (isKenyaCounty(next) || next === saved) return null;
  return COUNTY_MESSAGE;
}
