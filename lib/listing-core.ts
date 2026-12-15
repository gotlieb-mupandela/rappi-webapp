import portalListKeys from "@/data/joma-portal-list-keys.json";
import { DPO_TEST_CODE } from "@/lib/dpo-test-product";

const PORTAL_LIST_KEYS = new Set(portalListKeys as string[]);
import { clientAssortment, surtidoCurveSizes, type ClientAssortment } from "@/lib/assortment";
import { matchesAudienceInFolder, productAudience } from "@/lib/audience";
import {
  AUDIENCES,
  CATEGORIES,
  HIDDEN_TYPE_FOLDERS,
  SUBCATEGORY_LABELS,
  matchesTypeFolder,
  subcategoryChipRank,
} from "@/lib/catalog";
import { sortByFolderOrder } from "@/lib/folder-order";
import { isJomaBrowseFolder } from "@/lib/joma-folder-meta";
import { cardImageUrl, hasUsableProductImage } from "@/lib/media";
import {
  LISTING_PAGE_SIZE,
  type ListingFacet,
  type ListingFilterOpts,
  type ListingItem,
  type ListingQuery,
  type ListingResult,
} from "@/lib/listing-types";
import { codeQuery, matchCodes, smartSearch, type SearchNote } from "@/lib/search-engine";
import { isZeroStockVisible } from "@/lib/visibility";
import { versionProductImages } from "@/lib/image-cache";
import { productLineLabel } from "@/lib/joma-item";
import { canonicalSlug } from "@/lib/slug-aliases";
import type { Product } from "@/lib/types";

export {
  listingHref,
  listingQueryFromSearchParams,
  listingQueryIsActive,
  parseListingQuery,
} from "@/lib/listing-query";

export { LISTING_PAGE_SIZE } from "@/lib/listing-types";
export type {
  ListingFacet,
  ListingFilterOpts,
  ListingItem,
  ListingQuery,
  ListingResult,
} from "@/lib/listing-types";

const CATEGORY_NAME_BY_SLUG: Record<string, string> = Object.fromEntries(
  CATEGORIES.map((c) => [c.slug, c.name.toLowerCase()]),
);

export function listingHubs(product: Pick<ListingItem, "category" | "hubs">): string[] {
  const extra = product.hubs ?? [];
  const out = [product.category];
  for (const h of extra) {
    if (h && h !== product.category && !out.includes(h)) out.push(h);
  }
  return out;
}

export function listingInHub(product: Pick<ListingItem, "category" | "hubs">, slug: string) {
  return product.category === slug || Boolean(product.hubs?.includes(slug));
}

export function listingHay(product: ListingItem): string {
  if (product.hay) return product.hay;
  const sub = (SUBCATEGORY_LABELS[product.subcategory] ?? product.subcategory).toLowerCase();
  // Supplier line text stays in the server haystack only. `hay` is stripped
  // before a row is sent to the browser.
  return `${product.code} ${product.item ?? ""} ${product.name} ${product.title} ${product.description ?? ""} ${CATEGORY_NAME_BY_SLUG[product.category] ?? ""} ${sub} ${product.category}`.toLowerCase();
}

export function searchListing(
  catalog: ListingItem[],
  query: string,
  category?: string,
): ListingItem[] {
  const q = query.trim().toLowerCase();
  let list = catalog.filter(
    (p) => (p as { available?: boolean }).available !== false && hasUsableProductImage(p as Product),
  );
  if (category && category !== "all") {
    list = list.filter((p) => listingInHub(p, category));
  }
  if (!q) return list;
  return searchListingWithNote(list, q, catalog).items;
}

/** Smart search (typos, synonyms, closest matches) over an already scoped list. */
export function searchListingWithNote(list: ListingItem[], query: string, catalog: ListingItem[] = list) {
  return smartSearch(list, query, listingHay, catalog);
}

export type { SearchNote };

function productHasImage(p: ListingItem) {
  if (typeof p.hasImage === "boolean") return p.hasImage;
  return hasUsableProductImage(p as Product);
}

function listingInFolder(product: ListingItem, key: string) {
  const want = canonicalSlug(key);
  return Boolean(product.folders?.some((folder) => canonicalSlug(folder) === want));
}

export function filterListing(
  catalog: ListingItem[],
  query: ListingQuery,
  opts?: ListingFilterOpts,
): ListingItem[] {
  const q = (query.q ?? "").trim();
  if (opts?.requireQuery && !q) return [];

  const scopedCat = opts?.categorySlug || query.cat;
  const sub = query.sub && query.sub !== "all" ? canonicalSlug(query.sub) : "";
  const group = query.group && query.group !== "all" ? canonicalSlug(query.group) : "";
  const size = query.size && query.size !== "all" ? query.size : "";
  // One Namibian size can cover two EU sizes (UK 9 = EU 43.5 and 44), sent as "43.5,44".
  const sizeSet = size ? new Set(size.split(",").map((s) => s.trim()).filter(Boolean)) : null;
  const audience = query.audience && query.audience !== "all" ? query.audience : "";
  const max = query.max ? Number(query.max) : NaN;
  const jomaGroup = group && isJomaBrowseFolder(group) ? group : "";

  let list: ListingItem[];
  // Sold-out products a code search may return: they have a product page ("Sold out").
  let soldOutHits: Set<ListingItem> | null = null;
  if (q) {
    const code = codeQuery(q);
    // A code search finds every product with a page, sold out or without photos:
    // the shopper is asking for that exact item.
    let codeHits = code
      ? matchCodes(
          catalog.filter((p) => p.available !== false || isZeroStockVisible(p)),
          code,
        )
      : [];
    if (scopedCat && scopedCat !== "all") codeHits = codeHits.filter((p) => listingInHub(p, scopedCat));
    if (codeHits.length) {
      list = [...codeHits].sort(
        (a, b) => Number(b.available !== false) - Number(a.available !== false),
      );
      soldOutHits = new Set(list.filter((p) => p.available === false));
      if (opts?.meta) opts.meta.searchNote = null;
    } else {
      let scoped = catalog.filter(
        (p) => (p as { available?: boolean }).available !== false && hasUsableProductImage(p as Product),
      );
      if (scopedCat && scopedCat !== "all") scoped = scoped.filter((p) => listingInHub(p, scopedCat));
      const found = searchListingWithNote(scoped, q, catalog);
      list = found.items;
      if (opts?.meta) opts.meta.searchNote = found.note;
    }
  } else if (jomaGroup) {
    list = catalog.filter((p) => productHasImage(p) && listingInFolder(p, jomaGroup));
    // Women's footwear folders (wf-*) show the portal's Footwear > WOMAN list as is,
    // including boots our classifier files under another hub.
    // Folders with a portal product list show that list as is: the portal decides
    // membership, not our hub classifier (e.g. Footshape FOR20S2727 in Running).
    if (
      scopedCat &&
      scopedCat !== "all" &&
      !jomaGroup.startsWith("wf-") &&
      !PORTAL_LIST_KEYS.has(jomaGroup)
    ) {
      list = list.filter((p) => listingInHub(p, scopedCat));
    }
  } else {
    list = catalog.filter(productHasImage);
    if (scopedCat && scopedCat !== "all") {
      list = list.filter((p) => listingInHub(p, scopedCat));
    }
  }
  // Unavailable rows and the checkout test SKU stay out of totals, pages, and facets.
  list = list.filter(
    (p) =>
      p.code !== DPO_TEST_CODE &&
      ((p as { available?: boolean }).available !== false || Boolean(soldOutHits?.has(p))),
  );

  if (opts?.badges?.length) {
    const badges = new Set(opts.badges);
    list = list.filter((p) => p.badge != null && badges.has(p.badge));
  }

  const filtered = list.filter((p) => {
    if (sub && canonicalSlug(p.subcategory) !== sub) return false;
    if (group) {
      if (jomaGroup) {
        if (!listingInFolder(p, jomaGroup)) return false;
      } else if (!matchesTypeFolder(p.subcategory, group)) {
        return false;
      }
    }
    if (audience && !matchesAudienceInFolder(p, audience, jomaGroup || undefined)) return false;
    if (sizeSet && !p.sizes.some((s) => sizeSet.has(s.size) && s.stock > 0)) return false;
    if (Number.isFinite(max) && p.price > max) return false;
    return true;
  });
  if (!jomaGroup) return filtered;
  return sortByFolderOrder(jomaGroup, filtered);
}

function facetCategories(list: ListingItem[]): ListingFacet[] {
  const counts = new Map<string, number>();
  for (const p of list) {
    for (const hub of listingHubs(p)) counts.set(hub, (counts.get(hub) ?? 0) + 1);
  }
  return CATEGORIES.map((c) => ({
    slug: c.slug,
    name: c.name,
    count: counts.get(c.slug) ?? 0,
  })).filter((c) => c.count > 0);
}

function facetAudiences(list: ListingItem[]): ListingFacet[] {
  const counts = new Map<string, number>();
  for (const p of list) {
    const audience = p.audience ?? productAudience(p);
    if (audience === "unisex") continue;
    counts.set(audience, (counts.get(audience) ?? 0) + 1);
  }
  return AUDIENCES.map((a) => ({
    slug: a.slug,
    name: a.name,
    count: counts.get(a.slug) ?? 0,
  })).filter((a) => a.count > 0);
}

function facetSubs(list: ListingItem[]): ListingFacet[] {
  const counts = new Map<string, number>();
  for (const p of list) {
    const slug = canonicalSlug(p.subcategory);
    counts.set(slug, (counts.get(slug) ?? 0) + 1);
  }
  return [...counts.entries()]
    .filter(([slug]) => !HIDDEN_TYPE_FOLDERS.has(slug))
    .map(([slug, count]) => ({
      slug,
      name: SUBCATEGORY_LABELS[slug] ?? slug,
      count,
    }))
    .sort(
      (a, b) =>
        subcategoryChipRank(a.slug) - subcategoryChipRank(b.slug) ||
        a.name.localeCompare(b.name),
    );
}

function facetSizes(list: ListingItem[]): string[] {
  const set = new Set<string>();
  for (const p of list) {
    const curves = surtidoCurveSizes(p);
    const curveSet = curves ? new Set(curves.map((size) => size.toUpperCase())) : null;
    p.sizes.forEach((s) => {
      if (/^(ONE|SKU|PACK)$/i.test(s.size) || s.stock <= 0) return;
      if (curveSet?.has(s.size.toUpperCase())) return;
      set.add(s.size);
    });
  }
  const order = ["XS", "S", "M", "L", "XL", "2XL", "3XL", "4XL", "ONE"];
  return [...set].sort((a, b) => {
    const ia = order.indexOf(a.toUpperCase());
    const ib = order.indexOf(b.toUpperCase());
    if (ia !== -1 && ib !== -1) return ia - ib;
    if (ia !== -1) return -1;
    if (ib !== -1) return 1;
    return a.localeCompare(b, undefined, { numeric: true });
  });
}

export function paginateListing(
  list: ListingItem[],
  query: ListingQuery,
  pageSize = LISTING_PAGE_SIZE,
): ListingResult {
  const rawPage = Number(query.page ?? 1);
  const pageCount = Math.max(1, Math.ceil(list.length / pageSize));
  const page = Number.isFinite(rawPage)
    ? Math.min(Math.max(1, Math.floor(rawPage)), pageCount)
    : 1;
  const start = (page - 1) * pageSize;
  return {
    products: list.slice(start, start + pageSize).map(toClientProduct),
    total: list.length,
    page,
    pageSize,
    pageCount,
    query: (query.q ?? "").trim(),
    facets: {
      categories: facetCategories(list),
      audiences: facetAudiences(list),
      subs: facetSubs(list),
      sizes: facetSizes(list),
    },
  };
}

/**
 * Category and subcategory as the catalog listing sends them.
 * The mobile feed reads this helper and does not rewrite the slugs.
 */
export function catalogProductFields(product: { category: string; subcategory: string }): {
  category: string;
  subcategory: string;
} {
  return {
    category: product.category,
    subcategory: product.subcategory,
  };
}

/**
 * Drop server-only search, folder, and supplier fields before sending a row to the browser.
 * Keeps the #98 cardImage and assortment fields, the #101 public `line`, and the stored
 * category and subcategory (catalogProductFields).
 */
export function toClientProduct<T extends Product & { cardImage?: string | null }>(
  product: T,
): Omit<T, "item" | "sheetCategory" | "cardImage"> & {
  line: string;
  assortment: ClientAssortment;
  cardImage: string | null;
} {
  const {
    hay: _hay,
    folders: _folders,
    item,
    sheetCategory: _sheetCategory,
    line,
    cardImage: existing,
    ...rest
  } = product as T & ListingItem & { line?: string; cardImage?: string | null };
  const fields = catalogProductFields(product);
  return {
    ...versionProductImages({
      ...rest,
      line: typeof line === "string" ? line : productLineLabel(item),
    }),
    category: fields.category,
    subcategory: canonicalSlug(fields.subcategory),
    cardImage: "cardImage" in product ? (existing ?? null) : cardImageUrl(product),
    assortment: clientAssortment(product),
  } as Omit<T, "item" | "sheetCategory" | "cardImage"> & {
    line: string;
    assortment: ClientAssortment;
    cardImage: string | null;
  };
}

/** Folder tiles carry a sample product. Strip supplier fields before the tile reaches the browser. */
export function toClientSamples<T extends { sample?: Product | null }>(tiles: T[]): T[] {
  return tiles.map((tile) =>
    tile.sample ? { ...tile, sample: toClientProduct(tile.sample) } : tile,
  );
}

export function buildListing(
  catalog: ListingItem[],
  query: ListingQuery,
  opts?: ListingFilterOpts,
): ListingResult {
  const audience = query.audience && query.audience !== "all" ? query.audience : "";
  const meta: { searchNote?: SearchNote | null } = {};
  const withMeta = { ...opts, meta };
  const beforeAudience = audience
    ? filterListing(catalog, { ...query, audience: undefined }, withMeta)
    : null;
  const groupKey = query.group && query.group !== "all" ? canonicalSlug(query.group) : "";
  const filtered = beforeAudience
    ? beforeAudience.filter((p) => matchesAudienceInFolder(p, audience, groupKey))
    : filterListing(catalog, query, withMeta);
  const result = paginateListing(filtered, query, opts?.pageSize ?? LISTING_PAGE_SIZE);
  if (beforeAudience) result.facets.audiences = facetAudiences(beforeAudience);
  // Keep every type listed while one is picked, so shoppers can switch between them.
  if (query.sub && query.sub !== "all") {
    const noSub = { ...query, sub: undefined };
    const base = audience
      ? filterListing(catalog, { ...noSub, audience: undefined }, opts).filter((p) =>
          matchesAudienceInFolder(p, audience, groupKey),
        )
      : filterListing(catalog, noSub, opts);
    result.facets.subs = facetSubs(base);
  }
  if (meta.searchNote) result.searchNote = meta.searchNote;
  return result;
}
