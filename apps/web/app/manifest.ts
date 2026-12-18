import type { MetadataRoute } from "next";
import { SITE_DESCRIPTION, SITE_NAME } from "@gouplift/shared/site";

// White on purpose: the site's header and pages are white, so the installed
// app's title bar and launch screen match instead of flashing another colour.
const PAGE_WHITE = "#ffffff";

export default function manifest(): MetadataRoute.Manifest {
  return {
    // A fixed id keeps the installed app the same app if start_url ever changes.
    id: "/",
    name: SITE_NAME,
    short_name: SITE_NAME,
    description: SITE_DESCRIPTION,
    lang: "en-GB",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: PAGE_WHITE,
    theme_color: PAGE_WHITE,
    categories: ["finance", "social"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      // Padded so Android's round and rounded-square masks don't cut the letters.
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    // Long-press menu on the Android home-screen icon.
    shortcuts: [
      {
        name: "Browse fundraisers",
        url: "/fundraisers",
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        ],
      },
      {
        name: "Start a fundraiser",
        url: "/fundraiser-form",
        icons: [
          { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        ],
      },
    ],
  };
}
