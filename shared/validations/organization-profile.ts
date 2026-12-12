import { z } from "zod";
import { normalizePlainText } from "../plain-text";

// What an organization may say about itself on its public page. The same rules
// run in the edit form and on the server. The name, type and registration
// details are not here: they are what was verified, so they don't change.

export const MAX_DESCRIPTION_LENGTH = 2000;
export const MAX_WEBSITE_LENGTH = 200;

/**
 * A website address someone typed, made into one we can link to, or null when
 * it can't be. "wemacentre.org" becomes "https://wemacentre.org/". Only http
 * and https, no sign-in details in the address, and a real-looking host.
 */
export function normaliseWebsite(input: string): string | null {
  const typed = input.trim();
  if (!typed || /\s/.test(typed)) return null;
  // "mailto:", "javascript:" and the like have a scheme but no "//".
  if (/^[a-z][a-z0-9+.-]*:/i.test(typed) && !/^https?:\/\//i.test(typed)) {
    return null;
  }

  const withScheme = /^https?:\/\//i.test(typed) ? typed : `https://${typed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password) return null;
  // "localhost" or "foo" is no website; a real one has a dot ("wema.org").
  if (!url.hostname.includes(".") || url.hostname.endsWith(".")) return null;
  return url.href;
}

export const organizationProfileSchema = z.object({
  description: z
    .string()
    .transform(normalizePlainText)
    .pipe(
      z
        .string()
        .max(
          MAX_DESCRIPTION_LENGTH,
          `Keep the description under ${MAX_DESCRIPTION_LENGTH} characters`,
        ),
    )
    // Blank means "none": the description is removed.
    .transform((text) => text || undefined),
  website: z
    .string()
    .trim()
    .max(MAX_WEBSITE_LENGTH, "That website address is too long")
    .transform((typed, ctx) => {
      if (!typed) return undefined;
      const website = normaliseWebsite(typed);
      if (!website) {
        ctx.addIssue({
          code: "custom",
          message: "Enter a valid website, like https://wemacentre.org",
        });
        return z.NEVER;
      }
      return website;
    }),
});

export type OrganizationProfileInput = z.input<
  typeof organizationProfileSchema
>;
export type OrganizationProfile = z.output<typeof organizationProfileSchema>;
