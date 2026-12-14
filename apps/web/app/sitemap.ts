import type { MetadataRoute } from "next";
import { fetchQuery } from "convex/nextjs";
import { api } from "@gouplift/backend/api";
import { buildSitemap, collectPages, MAX_SITEMAP_URLS } from "@/lib/seo";

// Rebuilt at most once an hour. A new fundraiser is listed within the hour,
// which is plenty for a crawler, and the page isn't regenerated on every visit
// from a bot. Without this the sitemap would be fixed at build time.
//
// `revalidate` alone is not enough: Convex's fetchQuery asks for a fresh answer
// every time (cache: "no-store"), and a route that does that is generated on
// every request, whatever `revalidate` says. So the route is also marked
// static, as the home and browse pages are. Check `next build` after touching
// this: the sitemap should be marked ○ or ●, not ƒ.
export const dynamic = "force-static";
export const revalidate = 3600;

const PAGE_SIZE = 100;
const HOUR_MS = 60 * 60 * 1000;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Rounded to the hour so the query's answer stays cacheable.
  const now = Math.floor(Date.now() / HOUR_MS) * HOUR_MS;

  try {
    const [organizations, fundraisers] = await Promise.all([
      collectPages(
        (cursor) =>
          fetchQuery(api.sitemap.organizationPage, {
            paginationOpts: { numItems: PAGE_SIZE, cursor },
          }),
        MAX_SITEMAP_URLS,
      ),
      collectPages(
        (cursor) =>
          fetchQuery(api.sitemap.fundraiserPage, {
            now,
            paginationOpts: { numItems: PAGE_SIZE, cursor },
          }),
        MAX_SITEMAP_URLS,
      ),
    ]);
    return buildSitemap({ fundraisers, organizations });
  } catch (error) {
    // Whatever is returned here is kept for the hour. Once the site is
    // running, a failed rebuild throws instead: Next then keeps serving the
    // last good sitemap and tries again on the next visit, rather than
    // replacing it with a short one that would last an hour.
    if (process.env.NEXT_PHASE !== "phase-production-build") throw error;
    // The build is the one time there is no earlier sitemap to keep. The
    // fixed pages are better than failing the deploy, and the first rebuild
    // after the hour lists the rest.
    console.error("[sitemap] could not read fundraisers:", error);
    return buildSitemap({ fundraisers: [], organizations: [] });
  }
}
