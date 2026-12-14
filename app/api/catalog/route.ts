import { NextResponse } from "next/server";
import { catalogVersion } from "@/lib/catalog-version";
import { LISTING_PAGE_SIZE } from "@/lib/listing-core";
import { canonicalQuerySlug } from "@/lib/slug-aliases";
import { getStorefrontListing } from "@/lib/storefront-listing";
import { getCatalog } from "@/lib/supabase/catalog";

export const runtime = "nodejs";
export const revalidate = 3600;

const LISTING_CACHE = "public, s-maxage=3600, stale-while-revalidate=86400";

export async function GET(request: Request) {
  const url = new URL(request.url);
  // Keep one public request from serializing the entire catalog.
  const requested = Number(url.searchParams.get("pageSize"));
  const pageSize = Number.isSafeInteger(requested) && requested > 0
    ? Math.min(requested, 120)
    : LISTING_PAGE_SIZE;
  const catalog = await getCatalog();
  const listing = await getStorefrontListing(
    {
      q: url.searchParams.get("q") ?? undefined,
      cat: url.searchParams.get("cat") ?? url.searchParams.get("category") ?? undefined,
      sub: canonicalQuerySlug(url.searchParams.get("sub")),
      group: canonicalQuerySlug(url.searchParams.get("group")),
      size: url.searchParams.get("size") ?? undefined,
      max: url.searchParams.get("max") ?? undefined,
      audience: url.searchParams.get("audience") ?? url.searchParams.get("gender") ?? undefined,
      page: url.searchParams.get("page") ?? undefined,
    },
    { pageSize },
  );

  return NextResponse.json(
    {
      version: catalogVersion(catalog),
      total: listing.total,
      page: listing.page,
      pageSize: listing.pageSize ?? LISTING_PAGE_SIZE,
      pageCount: listing.pageCount,
      facets: listing.facets,
      products: listing.products,
    },
    {
      headers: {
        "Cache-Control": LISTING_CACHE,
        "CDN-Cache-Control": LISTING_CACHE,
      },
    },
  );
}
