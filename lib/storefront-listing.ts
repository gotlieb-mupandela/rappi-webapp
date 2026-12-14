import "server-only";

import { unstable_cache } from "next/cache";
import { CATALOG_CACHE_TAG } from "@/lib/catalog-cache-tag";
import { catalogVersion } from "@/lib/catalog-version";
import { buildListing } from "@/lib/listing-core";
import type { ListingFilterOpts, ListingQuery, ListingResult } from "@/lib/listing-types";
import { getCatalog } from "@/lib/supabase/catalog";

/**
 * Cache the CPU-heavy catalog scan, not just the response headers. The catalog
 * version keeps a new baked/live snapshot from reusing an older listing, while
 * the tag lets catalog revalidation invalidate all query variants together.
 */
const getCachedListing = unstable_cache(
  async (
    _catalogVersion: string,
    query: ListingQuery,
    opts?: ListingFilterOpts,
  ): Promise<ListingResult> => buildListing(await getCatalog(), query, opts),
  // The data cache outlives deploys; key it by commit so a search or listing fix
  // shows straight away instead of serving results built by the old code.
  ["storefront-listing-v2", process.env.VERCEL_GIT_COMMIT_SHA ?? process.env.CF_PAGES_COMMIT_SHA ?? "dev"],
  { revalidate: 1800, tags: [CATALOG_CACHE_TAG] },
);

export async function getStorefrontListing(
  query: ListingQuery,
  opts?: ListingFilterOpts,
): Promise<ListingResult> {
  // Keep empty search requests allocation-free; search bots often probe this URL.
  if (opts?.requireQuery && !(query.q ?? "").trim()) {
    return buildListing([], query, opts);
  }
  const catalog = await getCatalog();
  // Tabbed folder pages request thousands of rows for client-side tab counts;
  // do not put those oversized payloads into the shared data cache.
  if ((opts?.pageSize ?? 24) > 120) {
    return buildListing(catalog, query, opts);
  }
  return getCachedListing(catalogVersion(catalog), query, opts);
}
