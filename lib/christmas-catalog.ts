import "server-only";

import { isKidsProduct } from "@/lib/audience";
import {
  CHRISTMAS_HERO_PICKS,
  GIFT_PICK_CODES,
  TOP_GIFT_CODES,
  matchesChristmasFilter,
  type ChristmasFilterId,
  type ChristmasHeroTile,
} from "@/lib/christmas";
import { homeSeason } from "@/lib/home-picks";
import { toClientProduct } from "@/lib/listing-core";
import { listingCardCandidates } from "@/lib/media";
import { offlineCatalog } from "@/lib/offline-catalog";
import { isSoldOut } from "@/lib/product-stock";
import { getProduct } from "@/lib/products";
import type { Product } from "@/lib/types";
import { withVat } from "@/lib/vat";
import { isDeliberatelyHidden } from "@/lib/visibility";

function isGiftEligible(p: Product | undefined | null): p is Product {
  if (!p) return false;
  if (p.available === false || p.comingSoon || isDeliberatelyHidden(p)) return false;
  if (isSoldOut(p) || p.sellAs) return false;
  return listingCardCandidates(p).length > 0;
}

/** 4 real live catalog products for the homepage Christmas Gift Hub banner. */
export function getChristmasHeroTiles(): ChristmasHeroTile[] {
  const out: ChristmasHeroTile[] = [];
  for (const spec of CHRISTMAS_HERO_PICKS) {
    const found = getProduct(spec.code);
    if (isGiftEligible(found)) {
      out.push({ product: toClientProduct(found), tagEn: spec.tagEn, tagFr: spec.tagFr });
    }
  }
  return out;
}

function dedupePush(target: Product[], seen: Set<string>, candidates: Product[], limit: number) {
  for (const p of candidates) {
    if (target.length >= limit) break;
    if (seen.has(p.code) || !isGiftEligible(p)) continue;
    seen.add(p.code);
    target.push(p);
  }
}

/**
 * Curated multi-category gift pool for the homepage interactive Christmas Gifts section
 * so every chip (All Gifts, Under N$500, Kids, Football, Running, Swimwear) shows real in-stock picks.
 */
export function getHomepageChristmasPool(): Product[] {
  const season = homeSeason();
  const pool: Product[] = [];
  const seen = new Set<string>();

  // 1. Keep the exact 8 primary seasonal picks first in order
  const primary = season.codes
    .map((code) => getProduct(code))
    .filter(isGiftEligible);
  dedupePush(pool, seen, primary, 8);

  // 2. Add curated gift picks
  const curated = [...GIFT_PICK_CODES, ...TOP_GIFT_CODES]
    .map((code) => getProduct(code))
    .filter(isGiftEligible);
  dedupePush(pool, seen, curated, 24);

  // 3. Ensure each homepage chip has at least 4-8 strong options
  const live = offlineCatalog.filter(isGiftEligible);
  const categories: Array<{ filter: ChristmasFilterId; min: number }> = [
    { filter: "under-500", min: 8 },
    { filter: "kids", min: 8 },
    { filter: "football", min: 8 },
    { filter: "running", min: 8 },
    { filter: "swimwear", min: 8 },
    { filter: "bags-balls", min: 8 },
  ];

  for (const { filter, min } of categories) {
    const existing = pool.filter((p) => matchesChristmasFilter(p, filter)).length;
    if (existing >= min) continue;
    const needed = min - existing;
    const matches = live.filter(
      (p) =>
        !seen.has(p.code) &&
        (filter === "kids" ? isKidsProduct(p) || matchesChristmasFilter(p, "kids") : matchesChristmasFilter(p, filter)),
    );
    // Spread across distinct product families (first 6 chars of code) for visual variety
    const families = new Set(pool.map((p) => p.code.slice(0, 6)));
    const diverse: Product[] = [];
    for (const p of matches) {
      const fam = p.code.slice(0, 6);
      if (families.has(fam)) continue;
      families.add(fam);
      diverse.push(p);
      if (diverse.length >= needed) break;
    }
    dedupePush(pool, seen, diverse.length >= needed ? diverse : matches, pool.length + needed);
  }

  return pool.map((p) => toClientProduct(p));
}

/**
 * Full Christmas Gift Hub catalog for `/christmas` with diverse families per filter.
 */
export function getChristmasHubProducts(filter: ChristmasFilterId = "all", limit = 48): Product[] {
  const base = getHomepageChristmasPool();
  const seen = new Set<string>();
  const out: Product[] = [];

  for (const p of base) {
    if (matchesChristmasFilter(p, filter)) {
      seen.add(p.code);
      out.push(p);
    }
  }

  if (out.length < limit) {
    const live = offlineCatalog.filter(isGiftEligible);
    const families = new Set(out.map((p) => p.code.slice(0, 6)));
    for (const p of live) {
      if (out.length >= limit) break;
      if (seen.has(p.code)) continue;
      const matches =
        filter === "kids"
          ? isKidsProduct(p) || matchesChristmasFilter(p, "kids")
          : filter === "under-500"
            ? withVat(p.unitPrice || p.price, 15) >= 120 && withVat(p.unitPrice || p.price, 15) <= 500
            : matchesChristmasFilter(p, filter);
      if (!matches) continue;
      const fam = p.code.slice(0, 6);
      if (families.has(fam)) continue;
      families.add(fam);
      seen.add(p.code);
      out.push(toClientProduct(p));
    }
  }

  return out.slice(0, limit);
}

/**
 * Static/ISR snapshot of all Christmas Gift Hub filter tabs (deduplicated product map + code lists),
 * so `/christmas` prerenders as static HTML and switches tabs instantaneously with zero server delay.
 */
export function getChristmasHubSnapshot(perFilterLimit = 28): {
  products: Product[];
  buckets: Record<ChristmasFilterId, string[]>;
} {
  const filterIds: ChristmasFilterId[] = [
    "all",
    "under-500",
    "kids",
    "football",
    "running",
    "swimwear",
    "bags-balls",
  ];
  const byCode = new Map<string, Product>();
  const buckets = {} as Record<ChristmasFilterId, string[]>;
  for (const id of filterIds) {
    const list = getChristmasHubProducts(id, id === "all" ? 36 : perFilterLimit);
    buckets[id] = list.map((p) => {
      if (!byCode.has(p.code)) byCode.set(p.code, p);
      return p.code;
    });
  }
  return { products: Array.from(byCode.values()), buckets };
}
