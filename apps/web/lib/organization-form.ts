// Small helpers for the create-an-organization form (components/web/organization).
// Plain functions so they can be tested without a browser.

/** The details step's fields, in the order they are on the page. */
export const BASICS_FIELDS = [
  "name",
  "organizationType",
  "registrationNumber",
  "description",
  "website",
  "contactEmail",
  "contactPhone",
] as const;

/** What is asked of each person listed as owning or controlling it, in page order. */
export const OWNER_FIELDS = [
  "fullName",
  "idType",
  "idNumber",
  "basis",
  "ownershipPercent",
  "role",
  "residenceCountry",
  "pepDeclared",
] as const;

type Issue = { path: readonly PropertyKey[]; message: string };

/**
 * The first message for each place on the form, keyed by where it belongs: a
 * field's name, or for a person in the list "<their key>-<field>" (the key is
 * how the form tells people apart, not their place in the list, so removing
 * someone above doesn't move their errors). A problem with the list as a whole,
 * such as shares that don't add up, goes under "beneficialOwners".
 */
export function organizationFormErrors(
  issues: readonly Issue[],
  ownerKeys: readonly string[],
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of issues) {
    const [first, second, third] = issue.path;
    let key = String(first ?? "");
    if (first === "beneficialOwners" && typeof second === "number") {
      const ownerKey = ownerKeys[second];
      key = ownerKey
        ? `${ownerKey}-${String(third ?? "")}`
        : "beneficialOwners";
    }
    if (key && !(key in errors)) errors[key] = issue.message;
  }
  // The list's own problem (shares that don't add up, say) is worked out from
  // whatever is typed so far, so while a person's fields are still wrong it
  // only describes a half-filled form. It is shown once they are right.
  if (Object.keys(errors).some((key) => key.startsWith("owner-"))) {
    delete errors.beneficialOwners;
  }
  return errors;
}

/** The answers step's fields in page order, with each person's fields where they sit. */
export function answersFocusOrder(ownerKeys: readonly string[]): string[] {
  return [
    "registeredCountry",
    "expectedAmountKes",
    "expectedTimeline",
    "beneficialOwners",
    ...ownerKeys.flatMap((key) =>
      OWNER_FIELDS.map((field) => `${key}-${field}`),
    ),
    "pepDeclared",
    "pepDetails",
    "prohibitedActivitiesAcknowledged",
  ];
}

/** The id of the control an error is filed under. */
export function fieldElementId(key: string): string {
  return key.startsWith("owner-") ? key : `org-${key}`;
}
