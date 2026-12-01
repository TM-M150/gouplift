// The four things an organization shows about itself on its public page, as
// staff and owners talk about them. Shared by the server (what a "clear" may
// name, what the audit log says) and the screens (checkboxes, labels).

export const PROFILE_FIELDS = [
  "logo",
  "banner",
  "description",
  "website",
] as const;

export type ProfileField = (typeof PROFILE_FIELDS)[number];

export const PROFILE_FIELD_LABELS: Record<ProfileField, string> = {
  logo: "Logo",
  banner: "Banner",
  description: "Description",
  website: "Website",
};

/** "logo", "logo and banner", "logo, banner and website". */
export function listProfileFields(fields: readonly ProfileField[]): string {
  const names = PROFILE_FIELDS.filter((field) => fields.includes(field));
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export const MIN_CLEAR_REASON_LENGTH = 10;
