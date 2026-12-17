import type { Market } from "@/lib/i18n/config";
import type { Product } from "@/lib/types";
import { isSoldOut } from "@/lib/product-stock";
import { withVat } from "@/lib/vat";

export const CHRISTMAS_PATH = "/christmas";

/**
 * Active through 26 Dec (Africa/Windhoek, UTC+2), matching `homeSeason()` in `lib/home-picks.ts`.
 * Set NEXT_PUBLIC_CHRISTMAS_THEME=on or off to force-preview or disable outside the window.
 */
export function isChristmasSeason(now = new Date()): boolean {
  const override = process.env.NEXT_PUBLIC_CHRISTMAS_THEME?.trim().toLowerCase();
  if (override === "on" || override === "true" || override === "1") return true;
  if (override === "off" || override === "false" || override === "0") return false;
  const local = new Date(now.getTime() + 2 * 3_600_000);
  return local.getUTCMonth() === 11 && local.getUTCDate() <= 26;
}

export type ChristmasFilterId =
  | "all"
  | "under-500"
  | "kids"
  | "football"
  | "running"
  | "swimwear"
  | "bags-balls";

export type ChristmasFilterDef = {
  id: ChristmasFilterId;
  labelEn: string;
  labelFr: string;
};

export const CHRISTMAS_FILTERS: readonly ChristmasFilterDef[] = [
  { id: "all", labelEn: "All Gifts", labelFr: "Tous les cadeaux" },
  { id: "under-500", labelEn: "Under N$500", labelFr: "Petits prix" },
  { id: "kids", labelEn: "Kids Gifts", labelFr: "Cadeaux enfants" },
  { id: "football", labelEn: "Football", labelFr: "Football" },
  { id: "running", labelEn: "Running", labelFr: "Course" },
  { id: "swimwear", labelEn: "Swimwear", labelFr: "Natation" },
  { id: "bags-balls", labelEn: "Bags & Balls", labelFr: "Sacs & ballons" },
] as const;

export function christmasFilterLabel(filter: ChristmasFilterDef, market: Market): string {
  return market === "eu" ? filter.labelFr : filter.labelEn;
}

export type ChristmasHeroTile = {
  product: Product;
  tagEn: string;
  tagFr: string;
};

/** 4 featured real Joma SKUs shown in the homepage Christmas Gift Hub hero banner. */
export const CHRISTMAS_HERO_PICKS: ReadonlyArray<{
  code: string;
  tagEn: string;
  tagFr: string;
}> = [
  { code: "TOJW2692TF", tagEn: "GIFT PICK", tagFr: "IDÉE CADEAU" },
  { code: "A141800D5101", tagEn: "GIFT PICK", tagFr: "IDÉE CADEAU" },
  { code: "RR200W2641", tagEn: "TOP GIFT", tagFr: "TOP CADEAU" },
  { code: "400007.100", tagEn: "UNDER N$500", tagFr: "PETIT PRIX" },
];

/** Curated flagship gifts (kept selective so grids look editorial, not badge-spammed). */
export const TOP_GIFT_CODES = new Set<string>([
  "TOJW2692TF",
  "RR200W2641",
  "ACUS2601AG",
  "400007.100",
  "ECUW2511FG",
  "PSTROW2617",
]);

export const GIFT_PICK_CODES = new Set<string>([
  "A141800D5101",
  "401707.041",
  "401648.100",
  "400006.100",
  "103843.100",
  "500789.991",
  "WSCHOW2602V",
  "WSCHOW2603V",
  "401984.104",
  "902448.745",
]);

export type ChristmasBadge = {
  kind: "top" | "pick" | "under500";
  label: string;
};

type GiftClassifiable = Pick<
  Product,
  | "code"
  | "category"
  | "subcategory"
  | "unitPrice"
  | "price"
  | "available"
  | "sizes"
  | "totalQty"
  | "stockQty"
  | "sellAs"
  | "name"
  | "displayName"
  | "comingSoon"
>;

const ALWAYS_GIFT_SUBCATEGORIES = new Set([
  "balls",
  "gk-gloves",
  "rackets",
]);

/**
 * Classifies whether a product earns a festive Gift badge across listings and PDPs.
 * Deliberately restrained so only flagship picks and gift-ready accessories get badged.
 */
export function christmasProductBadge(
  product: GiftClassifiable,
  market: Market = "na",
  now = new Date(),
): ChristmasBadge | null {
  if (!isChristmasSeason(now)) return null;
  if (product.available === false || product.comingSoon || isSoldOut(product)) return null;
  if (product.sellAs) return null;

  const isFr = market === "eu";
  const priceInclVat = withVat(product.unitPrice || product.price, 15);

  if (TOP_GIFT_CODES.has(product.code)) {
    return {
      kind: "top",
      label: isFr ? "Top cadeau" : "Top gift",
    };
  }

  if (GIFT_PICK_CODES.has(product.code)) {
    return {
      kind: "pick",
      label: isFr ? "Idée cadeau" : "Gift pick",
    };
  }

  if (ALWAYS_GIFT_SUBCATEGORIES.has(product.subcategory)) {
    if (!isFr && priceInclVat >= 120 && priceInclVat <= 500) {
      return { kind: "under500", label: "Under N$500" };
    }
    return { kind: "pick", label: isFr ? "Idée cadeau" : "Gift pick" };
  }

  return null;
}

/** Matches a product to one of the Christmas Gift Hub filter chips. */
export function matchesChristmasFilter(product: Product, filter: ChristmasFilterId): boolean {
  if (filter === "all") return true;
  if (filter === "under-500") {
    const inclVat = withVat(product.unitPrice || product.price, 15);
    return inclVat > 0 && inclVat <= 500;
  }
  if (filter === "kids") {
    const text = `${product.displayName ?? ""} ${product.name ?? ""} ${product.subcategory}`.toLowerCase();
    return (
      product.subcategory.includes("kids") ||
      /\b(jr|junior|kids|child|youth|school)\b/i.test(text) ||
      product.code.startsWith("500") ||
      product.code.startsWith("600") ||
      product.code.startsWith("TOJ") ||
      product.code.startsWith("WSCH") ||
      product.code.startsWith("JHI")
    );
  }
  if (filter === "football") {
    return (
      product.category === "football" ||
      /football|turf|futsal|gk-gloves|balls|boots/i.test(product.subcategory) ||
      /\b(toledo|ball|torino|goalkeeper|boot|turf|futsal)\b/i.test(`${product.displayName ?? ""} ${product.name ?? ""}`)
    );
  }
  if (filter === "running") {
    return (
      product.category === "running-fitness" ||
      /running|trail/i.test(product.subcategory) ||
      /\b(r\.2000|r\.3000|r\.5000|r\.6000|running|trail)\b/i.test(`${product.displayName ?? ""} ${product.name ?? ""}`)
    );
  }
  if (filter === "swimwear") {
    return (
      product.category === "swimming" ||
      /swim|pool|beach/i.test(`${product.subcategory} ${product.displayName ?? ""} ${product.name ?? ""}`)
    );
  }
  if (filter === "bags-balls") {
    return (
      product.category === "balls-bags" ||
      /bags|balls|caps|gloves/i.test(product.subcategory) ||
      /\b(bag|backpack|ball)\b/i.test(`${product.displayName ?? ""} ${product.name ?? ""}`)
    );
  }
  return true;
}
