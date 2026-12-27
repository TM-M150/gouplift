export const SITE_NAME = "GoUplift";

export const SITE_URL = "https://www.gouplift.africa";

export const SITE_TITLE = "GoUplift | Crowdfunding for Kenya";

// The picture shown when a link is shared. It is built in app/opengraph-image.tsx.
// A page that sets its own openGraph or twitter metadata replaces the shared
// defaults, picture included, so such pages list it again with this.
export const SHARE_IMAGE = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: "GoUplift: crowdfunding for Kenya",
};

/**
 * The people behind GoUplift, named in every page's metadata (the author tags
 * in the page's head, which search engines and link previews can read) and
 * nowhere else: no page shows the names to visitors, and the pages' structured
 * data doesn't repeat them. The idea for GoUplift is Darius Densel's; the
 * website was built by Tommy Maro.
 */
export const SITE_PEOPLE = {
  idea: "Darius Densel",
  builder: "Tommy Maro",
} as const;

export const SITE_DESCRIPTION =
  "GoUplift is a Kenyan crowdfunding platform. Start a fundraiser, tell your story and accept donations in Kenyan shillings by M-Pesa, Airtel Money or card, or in US dollars through PayPal.";

/**
 * Where people can reach GoUplift. Only real details go here: the footer shows
 * "Contact Support" and the Community links only when these are filled in, so
 * nothing points at an address or account that isn't ours. The support address
 * is also where replies to the emails GoUplift sends are pointed (Reply-To);
 * set it to null and those emails carry no Reply-To. The community accounts
 * are still empty because none exist yet.
 */
export const SUPPORT_EMAIL: string | null = "support@gouplift.africa";

export const SOCIAL_LINKS: Array<{ href: string; label: string }> = [];
