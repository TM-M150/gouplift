import { absoluteUrl } from "./seo";
import { shareDescription } from "./share";
import {
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_PEOPLE,
  SITE_URL,
  SOCIAL_LINKS,
} from "@gouplift/shared/site";

// What search engines (and anything else that reads a page's data, such as an
// AI assistant) are told about a page beyond its title and description:
// JSON-LD, using the schema.org vocabulary. Kept here, apart from the pages, so
// the rules can be tested without a running site or a database.
//
// The rules these follow:
//  * Say only what the page itself says. Markup about something a visitor
//    can't see is against Google's guidelines, and can cost a site its rich
//    results.
//  * Never a private field. Each builder takes only the fields it names, so a
//    new field on a record can't end up in a page's data by accident, and no
//    one's name (a beneficiary's, a creator's) is added beyond what the page
//    already shows.
//  * No markup for a rich result GoUplift isn't eligible for. FAQPage is only
//    shown by Google for well-known government and health sites; Product,
//    Review, Event and the like would misdescribe a fundraiser.

export type JsonLd = Record<string, unknown>;

export const ORGANIZATION_ID = `${SITE_URL}/#organization`;
export const WEBSITE_ID = `${SITE_URL}/#website`;

/**
 * JSON-LD as the text of a <script> tag. Several fields are written by
 * visitors (a fundraiser's title and story, an organization's description), so
 * "<" is written as <: a "</script>" in a title can't end the tag early
 * and run what follows. The two line separators are escaped as well, which
 * older browsers treat as line ends inside a script.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function graph(...nodes: Array<JsonLd | null>): JsonLd {
  return {
    "@context": "https://schema.org",
    "@graph": nodes.filter((node): node is JsonLd => node !== null),
  };
}

/** Pictures must be https, or search engines drop them. */
function pictureUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

function isoDate(ms: number | null | undefined): string | null {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return null;
  return new Date(ms).toISOString();
}

function person(name: string): JsonLd {
  return { "@type": "Person", name };
}

/** One level of a trail of links, from the homepage down. */
export type Crumb = { name: string; path: string };

export function breadcrumbList(trail: Crumb[]): JsonLd {
  return {
    "@type": "BreadcrumbList",
    itemListElement: trail.map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.name,
      item: absoluteUrl(crumb.path),
    })),
  };
}

/** A page that is nothing but its place in the site: Home > Pricing. */
export function breadcrumbsGraph(...trail: Crumb[]): JsonLd {
  return graph(breadcrumbList([{ name: SITE_NAME, path: "/" }, ...trail]));
}

/**
 * GoUplift itself. The people are named only where a page names them for
 * visitors too (the About page): the idea is Darius Densel's, the website was
 * built by Tommy Maro.
 */
function siteNodes(options: { credits: boolean }): [JsonLd, JsonLd] {
  const organization: JsonLd = {
    "@type": "Organization",
    "@id": ORGANIZATION_ID,
    name: SITE_NAME,
    url: SITE_URL,
    description: SITE_DESCRIPTION,
    logo: {
      "@type": "ImageObject",
      url: absoluteUrl("/apple-icon.png"),
      width: 150,
      height: 150,
    },
    areaServed: { "@type": "Country", name: "Kenya" },
    // Empty until there are real accounts: nothing points at one that isn't ours.
    ...(SOCIAL_LINKS.length > 0
      ? { sameAs: SOCIAL_LINKS.map((link) => link.href) }
      : {}),
    ...(options.credits ? { founder: person(SITE_PEOPLE.idea) } : {}),
  };
  const website: JsonLd = {
    "@type": "WebSite",
    "@id": WEBSITE_ID,
    url: SITE_URL,
    name: SITE_NAME,
    description: SITE_DESCRIPTION,
    inLanguage: "en-KE",
    publisher: { "@id": ORGANIZATION_ID },
    ...(options.credits ? { creator: person(SITE_PEOPLE.builder) } : {}),
  };
  return [organization, website];
}

/** The homepage: who runs the site, and the site itself. */
export function homeGraph(): JsonLd {
  return graph(...siteNodes({ credits: false }));
}

/** The About page: the same, and who is behind GoUplift, as the page says. */
export function aboutGraph(input: {
  path: string;
  name: string;
  description: string;
}): JsonLd {
  const url = absoluteUrl(input.path);
  return graph(
    {
      "@type": "AboutPage",
      "@id": `${url}#webpage`,
      url,
      name: input.name,
      description: input.description,
      isPartOf: { "@id": WEBSITE_ID },
      about: { "@id": ORGANIZATION_ID },
      breadcrumb: breadcrumbList([
        { name: SITE_NAME, path: "/" },
        { name: input.name, path: input.path },
      ]),
    },
    ...siteNodes({ credits: true }),
  );
}

const DESCRIPTION_LENGTH = 300;

/**
 * A fundraiser's page. It carries the page's own words, picture and dates,
 * and, while it takes donations, a donate action. Neither the creator nor the
 * person it is for is named, and the amounts aren't included: there is no
 * schema.org type for a fundraiser, and a total here would only go stale.
 */
export function fundraiserGraph(input: {
  id: string;
  title: string;
  tagline?: string | null;
  story: string;
  imageUrl?: string | null;
  location?: string | null;
  createdAt: number;
  updatedAt: number;
  /** Active and not past its end date. */
  acceptingDonations: boolean;
  /** The organization the money is for, when it is for one. */
  recipient?: { slug: string; name: string } | null;
}): JsonLd {
  const path = `/fundraiser/${encodeURIComponent(input.id)}`;
  const url = absoluteUrl(path);
  const image = pictureUrl(input.imageUrl);

  return graph({
    "@type": "WebPage",
    "@id": `${url}#webpage`,
    url,
    name: input.title,
    description: shareDescription(
      [input.tagline, input.story],
      "Support this fundraiser on GoUplift.",
      DESCRIPTION_LENGTH,
    ),
    inLanguage: "en",
    isPartOf: { "@id": WEBSITE_ID },
    publisher: { "@id": ORGANIZATION_ID },
    breadcrumb: breadcrumbList([
      { name: SITE_NAME, path: "/" },
      { name: "Fundraisers", path: "/fundraisers" },
      { name: input.title, path },
    ]),
    datePublished: isoDate(input.createdAt) ?? undefined,
    dateModified: isoDate(input.updatedAt) ?? undefined,
    ...(image
      ? {
          primaryImageOfPage: { "@type": "ImageObject", url: image },
          image,
        }
      : {}),
    ...(input.location
      ? { contentLocation: { "@type": "Place", name: input.location } }
      : {}),
    ...(input.acceptingDonations
      ? {
          potentialAction: {
            "@type": "DonateAction",
            name: "Donate",
            target: url,
            ...(input.recipient
              ? {
                  recipient: {
                    "@type": "Organization",
                    name: input.recipient.name,
                    mainEntityOfPage: absoluteUrl(
                      `/organizations/${encodeURIComponent(input.recipient.slug)}`,
                    ),
                  },
                }
              : {}),
          },
        }
      : {}),
  });
}

/**
 * A verified organization's page, from what the page shows. Its own website
 * isn't named as the organization's address (sameAs or url): anyone can type
 * any website into their profile, and search engines use those links to decide
 * who an entity is. The registration number is the one the page shows, which is
 * there only once a reviewer has confirmed it.
 */
export function organizationGraph(input: {
  slug: string;
  name: string;
  description?: string | null;
  logoUrl?: string | null;
  imageUrl?: string | null;
  /** Registered with the regulator for public benefit organizations. */
  isPublicBenefit: boolean;
  registrationNumber?: string | null;
}): JsonLd {
  const path = `/organizations/${encodeURIComponent(input.slug)}`;
  const url = absoluteUrl(path);
  const logo = pictureUrl(input.logoUrl);
  const image = pictureUrl(input.imageUrl);
  const description = input.description
    ? shareDescription([input.description], "", DESCRIPTION_LENGTH)
    : "";

  return graph(
    {
      "@type": "WebPage",
      "@id": `${url}#webpage`,
      url,
      name: input.name,
      isPartOf: { "@id": WEBSITE_ID },
      publisher: { "@id": ORGANIZATION_ID },
      mainEntity: { "@id": `${url}#organization` },
      breadcrumb: breadcrumbList([
        { name: SITE_NAME, path: "/" },
        { name: "Organizations", path: "/organizations" },
        { name: input.name, path },
      ]),
    },
    {
      "@type": input.isPublicBenefit ? "NGO" : "Organization",
      "@id": `${url}#organization`,
      name: input.name,
      mainEntityOfPage: url,
      ...(description ? { description } : {}),
      ...(logo ? { logo } : {}),
      ...(image ? { image } : {}),
      ...(input.registrationNumber
        ? {
            identifier: {
              "@type": "PropertyValue",
              propertyID: "Registration number",
              value: input.registrationNumber,
            },
          }
        : {}),
    },
  );
}
