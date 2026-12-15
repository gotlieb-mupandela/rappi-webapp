import { formatPrice } from "@/lib/format";
import type { Product } from "@/lib/types";
import { makeT, type TFunction } from "@/lib/i18n/translate";
import apparelAssortmentData from "@/data/apparel-assortments.json";
import type { Market } from "@/lib/i18n/config";
import { marketSplitText } from "@/lib/shoe-sizes";

/**
 * Headwear (caps/hats/visors/beanies) and balls at/above these NAD sell
 * prices are treated as wholesale packs, not silent single pieces.
 * Pack size is unknown from the feed — do not divide into a unit price.
 */
export const WHOLESALE_HEADWEAR_THRESHOLD_NAD = 1000;
export const WHOLESALE_BALL_THRESHOLD_NAD = 1000;

/** Joma apparel size codes (not footwear EU sizes like S25/S28). */
const CLOTHING_SIZE = /^S0[1-9]$|^S1[01]$/i;

const APPAREL_SUBS = new Set([
  "tees",
  "tees-kids",
  "polos",
  "pants",
  "shorts",
  "jackets",
  "hoodies",
  "tops",
  "bras",
  "underwear",
  "skins",
  "skirts",
  "dresses",
  "tracksuits",
  "swimwear",
  "tights",
  "leggings",
  "jerseys",
  "sets",
]);

const APPAREL_NAME =
  /\b(shirt|t-shirts?|tees?|polo|short|bermuda|pant|trouser|jacket|anorak|hoodie|sweatshirt|sweat|top|tank|bra|brief|briefs|boxer|boxers|underwear|slip|skirt|dress|tight|legging|jersey|tracksuit)\b/i;

const NAMED_PACK = /\bpack(?:\s+of)?\s+(\d+)\b/i;
const BOX_OF = /\bbox of\s+(\d+)\b/i;
const MULTIPACK_RE = /\bmultipack\b/i;
const EVENTOS_PACK_CODE = /^105463\./i;
const EVENTOS_NAME_RE = /\beventos\b/i;
const EVENTOS_TEE_RE = /\b(t-?shirts?|tees?)\b/i;
const NOT_EVENTOS_PACK_RE = /\b(sack|bag|backpack)\b/i;

export const EVENTOS_TEE_PACK_SIZE = 25;
export const EVENTOS_TEE_PACK_THRESHOLD_NAD = 2000;

const FOOTWEAR_NAME =
  /\b(sneaker|sandal|barefoot|shoe|boot|cleat|spike|trainer|footwear)\b/i;
const NOT_FOOTWEAR =
  /\b(shoe bag|bag|backpack|shirt|t-shirt|short|bermuda|jacket|sweat|pant|tight|legging|bra|sock|dress|skirt|glove|cap|hat)\b/i;
const FOOTBALL_SURFACE =
  /\b(turf|firm ground|soft ground|artificial grass|futsal|indoor)\b/i;

export type AssortmentInfo = {
  isAssortment: boolean;
  /** Exact count when the name/sheet encodes it; otherwise null. */
  packSize: number | null;
  label: string;
  pairHint: string | null;
  /** Keep the Joma size run (e.g. bib S01–S04) instead of collapsing to PACK. */
  preserveSizes?: boolean;
  kind?: "named" | "multipack" | "wholesale" | "wholesale-pack" | "pack" | "assortment";
};

/** Values passed to t(). `unitKey` is not a message placeholder. */
export type AssortmentLabelParams = Record<string, string | number>;

/**
 * One assortment size slot (curve code or PACK), as the picker and stock table label it.
 * Ordinary wearable sizes are not included.
 */
export type ClientAssortmentSize = {
  size: string;
  label: string;
  pairCount: number | null;
  split: string | null;
  labelKey: string | null;
  labelParams: AssortmentLabelParams | null;
};

/**
 * Pack and assortment facts the storefront already shows, in English.
 * `label` is the badge. `titleSuffix` is appended to the product title
 * (leading separator included) and is null when the title stays as stored.
 * `pairCount` is the count the product page prints, in pairs or pieces.
 * It is null when the page has no single count.
 * Localize with t(labelKey, labelParams). When `unitKey` is present, set
 * `unit` to t(unitKey) first. When `labelParams.code` is set and `labelKey`
 * is `product.assortment`, the size text is `${code} · ${t("product.assortment")}`.
 * No price is computed here.
 */
export type ClientAssortment = {
  label: string | null;
  pairCount: number | null;
  isPack: boolean;
  kind: string;
  labelKey: string | null;
  labelParams: AssortmentLabelParams | null;
  titleSuffix: string | null;
  titleKey: string | null;
  titleParams: AssortmentLabelParams | null;
  sizes: ClientAssortmentSize[];
};

/** Explicit pack-policy flag values (see Product.sellAs). */
export type SellAs = "pack" | "assortment" | "multipack";

export const BIB_PACK_PRICE_NAD = 783;

const BIB_CODE = /^101686\./i;
const TRAINING_BIB_RE = /\b(training bibs?|petos(?:\s+de\s+entrenamiento|\s+entrenamiento)?)\b/i;
const NOT_BIB_PACK_RE = /\b(gps bib|crono bib|myskin)\b/i;

export function isTrainingBibPack(product: Product) {
  if (BIB_CODE.test(product.code)) return true;
  const text = blob(product);
  if (!TRAINING_BIB_RE.test(text) || NOT_BIB_PACK_RE.test(text)) return false;
  return (product.sizeOptions ?? []).some((s) => /^S0\d$/i.test(s));
}

export function isFixedBibPack(product: Product) {
  return BIB_CODE.test(product.code);
}

function blob(product: Product) {
  return [product.displayName, product.name, product.title, product.item, product.sheetCategory]
    .filter(Boolean)
    .join(" ");
}

/**
 * Pairs vs pcs. Category is not enough: court, trail and lifestyle boxes are
 * often filed under the sport hub (basketball, padel, sportswear) rather than
 * shoes. A shoe subcategory, a footwear name, or a supplier footwear code
 * (no dot — garment packs use 500747.475) decides the unit. Balls stay pcs.
 */
export function isFootwearSku(product: Product) {
  if (isBallSku(product)) return false;
  if (product.subcategory === "bags" || /\bshoe bags?\b/i.test(blob(product))) return false;
  if (product.category === "shoes") return true;
  if (SHOE_SUBS.has(product.subcategory)) return true;
  const text = blob(product);
  if (NOT_FOOTWEAR.test(text) && !FOOTWEAR_NAME.test(text)) return false;
  if (FOOTWEAR_NAME.test(text)) return true;
  if (product.category === "football" && FOOTBALL_SURFACE.test(text)) return true;
  if (!product.code.includes(".") && /^[A-Z]/i.test(product.code)) {
    if (/\b(ball|wristband|bag|sock|bib|glove|cap|hat)\b/i.test(text)) return false;
    return true;
  }
  return false;
}

export function isApparelSku(product: Product) {
  if (isFootwearSku(product)) return false;
  if (APPAREL_SUBS.has(product.subcategory)) return true;
  return APPAREL_NAME.test(blob(product));
}

/** True when every size is on the Joma clothing grid S01–S11. */
export function hasClothingSizeGrid(product: Product) {
  const sizes = product.sizeOptions ?? [];
  return sizes.length > 0 && sizes.every((s) => CLOTHING_SIZE.test(s));
}

function namedPackSize(product: Product): number | null {
  const text = blob(product);
  const pack = text.match(NAMED_PACK);
  if (pack) return Number(pack[1]);
  const box = text.match(BOX_OF);
  if (box) return Number(box[1]);
  return null;
}

export function isEventosTeePack(product: Product) {
  if (EVENTOS_PACK_CODE.test(product.code)) return true;
  const text = blob(product);
  if (!EVENTOS_NAME_RE.test(text) || !EVENTOS_TEE_RE.test(text)) return false;
  if (NOT_EVENTOS_PACK_RE.test(text)) return false;
  const price = product.price || product.unitPrice || 0;
  return price >= EVENTOS_TEE_PACK_THRESHOLD_NAD;
}

export function isMultipack(product: Product) {
  return MULTIPACK_RE.test(blob(product));
}

type ApparelCurvePiece = { size: string; qty: number };
type ApparelCurve = { size: string; pieces: number; split: ApparelCurvePiece[] };
type ApparelAssortmentRow = { code: string; pack_size: number; curves?: ApparelCurve[] };

const RECORDED_PACKS = new Map(
  ((apparelAssortmentData as { products: ApparelAssortmentRow[] }).products ?? []).map((row) => [
    row.code,
    row,
  ]),
);

function formatPackSplit(split: ApparelCurvePiece[]) {
  return split.map((piece) => `${piece.size}×${piece.qty}`).join(", ");
}

function recordedRow(product: Product) {
  return RECORDED_PACKS.get(product.code) ?? null;
}

type RecordedCurveView = { size: string; pieces: number; text: string };

function recordedCurveViews(product: Product): RecordedCurveView[] {
  const row = recordedRow(product);
  if (!row?.curves?.length) return [];
  return row.curves.map((curve) => ({
    size: curve.size.toUpperCase(),
    pieces: curve.pieces,
    text: formatPackSplit(curve.split),
  }));
}

/** True when this SKU has a supplier size breakdown in the assortment file. */
export function isRecordedApparelPack(product: Product) {
  return recordedCurveViews(product).length > 0;
}

/** Sizes and quantities inside the pack, once per distinct breakdown. */
export function recordedPackContents(product: Product): string | null {
  const views = recordedCurveViews(product);
  if (!views.length) return null;
  return [...new Set(views.map((view) => view.text))].join(" · ");
}

/**
 * Breakdown for one style size. A single recorded curve also covers a site
 * size code that does not match the supplier code.
 */
export function recordedSizeSplit(product: Product, size: string): string | null {
  const views = recordedCurveViews(product);
  if (!views.length) return null;
  const match = views.find((view) => view.size === size.toUpperCase());
  if (match) return match.text;
  if (views.length === 1) return views[0].text;
  return null;
}

const SOCK_RE = /\b(socks?|calcet(?:ines|in)?)\b/i;

export function isSockSku(product: Product) {
  if (product.subcategory === "socks") return true;
  return SOCK_RE.test(blob(product));
}

/**
 * Pairs only for footwear and socks. Balls, caps, and other pieces stay pcs
 * even when a code looks like footwear.
 */
export function packUnitKey(product: Product): "product.pairs" | "product.pcs" {
  if (isBallSku(product) || isHeadwearSku(product)) return "product.pcs";
  if (isSockSku(product) || isFootwearSku(product)) return "product.pairs";
  return "product.pcs";
}

function packUnitParams(product: Product, n: number): AssortmentLabelParams {
  const unitKey = packUnitKey(product);
  return { n, unit: en(unitKey), unitKey };
}

const HEADWEAR_RE = /\b(caps?|hats?|visors?|beanies?)\b/i;
const HEADWEAR_NOT = /\bscrum\b/i;
const BALL_RE = /\b(balls?|bal[oó]n)\b/i;
const BALL_NOT = /\b(bag|backpack|pants)\b/i;

export function isHeadwearSku(product: Product) {
  if (product.subcategory === "caps") return true;
  if (HEADWEAR_NOT.test(blob(product))) return false;
  return HEADWEAR_RE.test(blob(product));
}

export function isBallSku(product: Product) {
  if (product.subcategory === "balls") return true;
  const text = blob(product);
  if (BALL_NOT.test(text)) return false;
  return BALL_RE.test(text);
}

/**
 * Headwear / balls at pack-looking prices: never render as silent singles.
 * No pack size is encoded in the feed, so packSize stays null and no
 * per-unit division is shown — do not invent 6/8/12 math here.
 */
export function isWholesaleHeadwearPack(product: Product) {
  if (!isHeadwearSku(product)) return false;
  const price = product.price || product.unitPrice || 0;
  return price >= WHOLESALE_HEADWEAR_THRESHOLD_NAD;
}

export function isWholesaleBallPack(product: Product) {
  if (!isBallSku(product)) return false;
  const price = product.price || product.unitPrice || 0;
  return price >= WHOLESALE_BALL_THRESHOLD_NAD;
}

function namedPackInfo(
  product: Product,
  packSize: number,
  format: (nad: number) => string,
): AssortmentInfo {
  const footwear = isFootwearSku(product);
  const unit = footwear ? "pairs" : "pcs";
  const price = product.price || product.unitPrice || 0;
  return {
    isAssortment: true,
    packSize,
    label: `Pack · ${packSize} ${unit}`,
    pairHint: footwear
      ? pairHint(price, packSize, format)
      : price > 0
        ? `About ${format(price / packSize)} each`
        : null,
    kind: "named",
  };
}

function pairHint(price: number, size: number | null, format = formatPrice) {
  if (!price || price <= 0) return null;
  if (size && size > 1) {
    return `About ${format(price / size)} / pair`;
  }
  return `About ${format(price / 8)} / pair (8) · ${format(price / 12)} / pair (12)`;
}

/**
 * Explicit pack-policy flags from the catalog row (data/b2c-price-fix-data.json).
 * Checked before any name/price sniffing so listed packs always render as packs.
 * pairHint stays null: the supplier unit figure is never our selling price,
 * so no per-unit math is shown for these packs.
 */
function explicitPackInfo(product: Product): AssortmentInfo | null {
  const sellAs = product.sellAs;
  if (!sellAs) return null;
  const n = product.packSize ?? null;
  if (sellAs === "multipack") {
    return {
      isAssortment: true,
      packSize: n && n > 1 ? n : null,
      label: "Multipack",
      pairHint: null,
      kind: "multipack",
    };
  }
  if (sellAs === "assortment") {
    const packSize = n && n > 1 ? n : null;
    const unit = isFootwearSku(product) ? "pairs" : "pcs";
    return {
      isAssortment: true,
      packSize,
      label: packSize ? `Assortment · ${packSize} ${unit}` : "Assortment pack",
      pairHint: null,
      kind: "assortment",
    };
  }
  if (n && n > 1) {
    return {
      isAssortment: true,
      packSize: n,
      label: `Pack of ${n}`,
      pairHint: null,
      kind: "pack",
    };
  }
  return {
    isAssortment: true,
    packSize: null,
    label: "Pack",
    pairHint: null,
    kind: "pack",
  };
}

const EU_SHOE_SIZE = /^(?:2[8-9]|[3-4]\d|5[0-2])(?:\.5)?$/;
/** Joma surtido box codes are S plus two digits (S27), never a wearable size. */
const SURTIDO_CODE = /^S\d{2}$/i;

/**
 * Curve code → pairs, taken from supplier-confirmed surtido rows where one
 * code mapped to a single pack size (S25 → 8, S28 → 12, …).
 */
const CURVE_PAIRS: Record<string, number> = {
  // Joma B2B: S05 is 12 pairs (22–29), not 8.
  S05: 12,
  S08: 8,
  // Joma B2B: S09 is 12 pairs (30–38).
  S09: 12,
  S10: 12,
  S11: 12,
  S12: 8,
  S16: 12,
  S22: 8,
  // S23 is 12 on every single-curve assortment that already carries a count (27 packs).
  S23: 12,
  S24: 12,
  S25: 8,
  // S26 is 12 on every labelled footwear row that carries it (22 packs, none at 8).
  S26: 12,
  // Joma B2B: S27 is 12 pairs (39–46).
  S27: 12,
  S28: 12,
  S32: 12,
  S35: 8,
};

/**
 * Pairs of each EU size inside one Joma assortment code.
 * Confirmed on the B2B portal. Codes without a row here get no invented run.
 */
const CURVE_SPLIT: Record<string, ReadonlyArray<readonly [number, number]>> = {
  S05: [
    [22, 1],
    [23, 1],
    [24, 1],
    [25, 1],
    [26, 2],
    [27, 2],
    [28, 2],
    [29, 2],
  ],
  S09: [
    [30, 2],
    [31, 2],
    [32, 2],
    [33, 1],
    [34, 1],
    [35, 1],
    [36, 1],
    [37, 1],
    [38, 1],
  ],
  S11: [
    [36, 1],
    [37, 2],
    [38, 3],
    [39, 3],
    [40, 2],
    [41, 1],
  ],
  S27: [
    [39, 1],
    [40, 1],
    [41, 2],
    [42, 2],
    [43, 2],
    [44, 2],
    [45, 1],
    [46, 1],
  ],
};

const SHOE_SUBS = new Set([
  "sneakers",
  "running-shoes",
  "trail-running",
  "court-shoes",
  "tennis-shoes",
  "padel-shoes",
  "pickleball-shoes",
  "handball-shoes",
  "badminton-shoes",
  "basketball-shoes",
  "outdoor-shoes",
  "hockey-shoes",
  "volleyball-shoes",
  "comfort-shoes",
  "flow",
  "joma-flow",
  "summer-shoes",
  "forloz",
  "boots",
  "futsal",
  "turf",
  "football-fg",
  "football-ag",
  "football-sg",
  "sandals",
  "barefoot",
  "kids-shoes",
  "training-shoes",
  "shoes",
]);

const SHOE_HINT = /\b(boot|shoe|sneaker|futsal|turf|barefoot|trainer|firm ground|artificial grass|soft ground|indoor|cleat)\b/i;
/** Not a footwear box, even when the size column is S01 / S10. */
const NOT_SURTIDO_BOX =
  /\b(bags?|bolsas?|socks?|calcet(?:ines|in)?|bibs?|shirts?|t-shirts?|tees?|polos?|shorts?|bermudas?|jackets?|pants?|tights?|leggings?|hoodies?|gloves?|caps?|hats?|hangers?|masks?|wristbands?|calves|calf)\b/i;

type CurveRead =
  | { kind: "locked"; n: number }
  | { kind: "partial"; n: number }
  | { kind: "conflict" }
  | { kind: "none" };

/**
 * Pair count from the size curve.
 * Locked = every size code is in the table and they agree.
 * A price ratio must not override that. Unknown codes (S17, S30, S49, …)
 * and mixed curves (S28 with S35) do not establish a count.
 */
function readCurve(sizes: string[]): CurveRead {
  if (!sizes.length) return { kind: "none" };
  const votes: number[] = [];
  let unknown = 0;
  for (const size of sizes) {
    const n = CURVE_PAIRS[size.toUpperCase()];
    if (n) votes.push(n);
    else unknown += 1;
  }
  if (!votes.length) return { kind: "none" };
  if (new Set(votes).size !== 1) return { kind: "conflict" };
  if (unknown) return { kind: "partial", n: votes[0] };
  return { kind: "locked", n: votes[0] };
}

/**
 * Footwear whose every size is a surtido curve (S27, S09, …), not an EU size.
 * Those codes are boxes, not a wearable size. Returns null for apparel, bibs,
 * and anything that still has a real size run.
 */
function isSurtidoBox(product: Product): boolean {
  const text = blob(product);
  if (NOT_SURTIDO_BOX.test(text)) return false;
  if (product.subcategory === "socks" || product.subcategory === "tees") return false;
  if (product.category === "shoes" || SHOE_SUBS.has(product.subcategory)) return true;
  // Boots filed on the sport hub (football / futsal / turf) rather than Shoes.
  if (SHOE_HINT.test(text) && !/\bindoor gym\b/i.test(text)) return true;
  // Joma footwear refs have no dot (SGOMES2601). Dotted codes are apparel and accessories.
  if (!product.code.includes(".") && /^[A-Z]/i.test(product.code)) return true;
  return false;
}

export function surtidoCurveSizes(product: Product): string[] | null {
  if (isTrainingBibPack(product)) return null;
  if (!isSurtidoBox(product)) return null;
  const sizes = product.sizeOptions ?? [];
  if (!sizes.length) return null;
  if (sizes.some((size) => EU_SHOE_SIZE.test(size))) return null;
  if (!sizes.every((size) => SURTIDO_CODE.test(size))) return null;
  return sizes;
}

/** Confirmed pairs for one curve code. Unknown codes stay null — never guessed. */
export function curvePairCount(size: string): number | null {
  return CURVE_PAIRS[size.toUpperCase()] ?? null;
}

/** EU sizes inside one confirmed assortment code, e.g. "39×1, 40×1, 41×2". */
export function curveSplitText(size: string): string | null {
  const rows = CURVE_SPLIT[size.toUpperCase()];
  if (!rows?.length) return null;
  return rows.map(([eu, pairs]) => `${eu}×${pairs}`).join(", ");
}

export type SurtidoPackLine = {
  code: string;
  pairs: number | null;
  split: string | null;
};

/** One line per pack code on the product. No size run is invented. */
export function surtidoPackLines(product: Product): SurtidoPackLine[] {
  const sizes = surtidoCurveSizes(product);
  if (!sizes) return [];
  return sizes.map((size) => {
    const code = size.toUpperCase();
    return { code, pairs: curvePairCount(code), split: curveSplitText(code) };
  });
}

/**
 * Picker / hover label for one pack code: "S27 · 12 pairs".
 * A code with no confirmed count stays "S27 · Assortment".
 */
function surtidoSizeParts(product: Product, size: string): { code: string | null; n: number | null } | null {
  const info = getAssortment(product);
  if (!info || info.kind !== "assortment") return null;
  const curve = size.toUpperCase();
  const isCurve = SURTIDO_CODE.test(curve);
  const isPackSlot = /^(PACK|SKU)$/i.test(size);
  if (!isCurve && !isPackSlot) return null;
  if (isCurve) return { code: curve, n: curvePairCount(curve) };
  return { code: null, n: info.packSize && info.packSize > 1 ? info.packSize : null };
}

const en = makeT();

const SINGLE_ASSORTMENT: ClientAssortment = {
  label: null,
  pairCount: null,
  isPack: false,
  kind: "single",
  labelKey: null,
  labelParams: null,
  titleSuffix: null,
  titleKey: null,
  titleParams: null,
  sizes: [],
};

/**
 * Localized badge, title, or size text for one label choice.
 * English `fallback` is what the storefront shows when the key is absent.
 */
export function renderAssortmentLabel(
  labelKey: string | null,
  labelParams: AssortmentLabelParams | null,
  t: TFunction,
  fallback: string | null,
): string | null {
  if (!labelKey) return fallback;
  const params = labelParams ? { ...labelParams } : undefined;
  if (
    params &&
    labelKey === "product.assortment" &&
    typeof params.code === "string" &&
    !Object.prototype.hasOwnProperty.call(params, "n")
  ) {
    return `${params.code} · ${t("product.assortment")}`;
  }
  if (params && typeof params.unitKey === "string") {
    params.unit = t(params.unitKey);
  }
  const rendered = t(labelKey, params);
  return rendered === labelKey ? fallback : rendered;
}

function unitParams(product: Product, n: number): AssortmentLabelParams {
  const unitKey = isFootwearSku(product) ? "product.pairs" : "product.pcs";
  return { n, unit: en(unitKey), unitKey };
}

function sizeNames(product: Product): string[] {
  if (product.sizeOptions?.length) return product.sizeOptions;
  return (product.sizes ?? []).map((row) => row.size);
}

/** Shoe pack breakdowns in the market's sizes (NA: UK). Socks and apparel stay as-is. */
export function shoeTextForMarket(product: Product, text: string, market: Market | undefined): string {
  if (market !== "na" || isSockSku(product) || !isFootwearSku(product)) return text;
  return marketSplitText(text, market);
}

/** English label for toasts that have no locale function. */
export function surtidoSizeText(product: Product, size: string, market?: Market): string | null {
  const text = surtidoSizeTextRaw(product, size);
  return text && market ? shoeTextForMarket(product, text, market) : text;
}

function surtidoSizeTextRaw(product: Product, size: string): string | null {
  const recorded = recordedSizeSplit(product, size);
  if (recorded) return recorded;
  const parts = surtidoSizeParts(product, size);
  if (!parts) return null;
  const unit = isFootwearSku(product) ? "pairs" : "pcs";
  if (parts.code && parts.n && parts.n > 1) return `${parts.code} · ${parts.n} ${unit}`;
  if (parts.code) return `${parts.code} · Assortment`;
  return parts.n && parts.n > 1 ? `Assortment · ${parts.n} ${unit}` : "Assortment";
}

function sizeLabelChoice(product: Product, size: string): ClientAssortmentSize | null {
  if (isRecordedApparelPack(product)) {
    const text = recordedSizeSplit(product, size);
    if (!text) return null;
    const views = recordedCurveViews(product);
    const match =
      views.find((view) => view.size === size.toUpperCase()) ??
      (views.length === 1 ? views[0] : undefined);
    return {
      size,
      label: text,
      pairCount: match && match.pieces > 1 ? match.pieces : null,
      split: text,
      labelKey: null,
      labelParams: null,
    };
  }
  const parts = surtidoSizeParts(product, size);
  if (!parts) return null;
  const split = parts.code ? curveSplitText(parts.code) : null;
  if (parts.code && parts.n && parts.n > 1) {
    const labelParams = { code: parts.code, ...unitParams(product, parts.n) };
    return {
      size,
      label: en("product.assortmentCode", labelParams),
      pairCount: parts.n,
      split,
      labelKey: "product.assortmentCode",
      labelParams,
    };
  }
  if (parts.code) {
    return {
      size,
      label: `${parts.code} · ${en("product.assortment")}`,
      pairCount: null,
      split,
      labelKey: "product.assortment",
      labelParams: { code: parts.code },
    };
  }
  if (parts.n && parts.n > 1) {
    const labelParams = unitParams(product, parts.n);
    return {
      size,
      label: en("product.assortmentNamed", labelParams),
      pairCount: parts.n,
      split: null,
      labelKey: "product.assortmentNamed",
      labelParams,
    };
  }
  return {
    size,
    label: en("product.assortment"),
    pairCount: null,
    split: null,
    labelKey: "product.assortment",
    labelParams: null,
  };
}

export function surtidoSizeLabel(product: Product, size: string, t: TFunction, market?: Market): string | null {
  const choice = sizeLabelChoice(product, size);
  if (!choice) return null;
  const text = renderAssortmentLabel(choice.labelKey, choice.labelParams, t, choice.label);
  return text && market ? shoeTextForMarket(product, text, market) : text;
}

function inferredCurveAssortment(product: Product): AssortmentInfo | null {
  const sizes = surtidoCurveSizes(product);
  if (!sizes) return null;
  const curve = readCurve(sizes);
  const packSize = curve.kind === "locked" ? curve.n : null;
  return {
    isAssortment: true,
    packSize,
    label: packSize ? `Assortment · ${packSize} pairs` : "Assortment pack",
    pairHint: null,
    kind: "assortment",
  };
}

/**
 * Surtido boxes are filed as curve codes (S28, S25, …), not EU sizes.
 * A fully known curve locks the pair count. Unknown or mixed curves are still
 * assortments — the count stays blank rather than a price guess.
 * The selling price is never changed here.
 */
export function applyInferredSurtidoAssortments<T extends Product>(catalog: T[]) {
  let labeled = 0;
  for (const product of catalog) {
    if (product.sellAs) continue;
    const info = inferredCurveAssortment(product);
    if (!info) continue;
    product.sellAs = "assortment";
    product.packSize = info.packSize;
    labeled += 1;
  }
  return labeled;
}

/**
 * Correct pair counts already stored on non-policy rows.
 * A locked curve replaces a disagreeing count (S28 labelled 8 → 12).
 * Policy pins are skipped. Counts with an unknown curve code are left for review.
 */
export function reconcileCurvePackSizes<T extends Product>(
  catalog: T[],
  pinned: ReadonlySet<string>,
) {
  let changed = 0;
  for (const product of catalog) {
    if (pinned.has(product.code)) continue;
    if (product.sellAs !== "assortment") continue;
    const read = readCurve(product.sizeOptions ?? []);
    if (read.kind === "locked" && product.packSize !== read.n) {
      product.packSize = read.n;
      changed += 1;
    }
  }
  return changed;
}

export function getAssortment(
  product: Product,
  format: (nad: number) => string = formatPrice,
): AssortmentInfo | null {
  const explicit = explicitPackInfo(product);
  if (explicit) return explicit;

  if (isTrainingBibPack(product)) {
    const price = product.price || product.unitPrice || BIB_PACK_PRICE_NAD;
    return {
      isAssortment: true,
      packSize: 10,
      label: "Pack of 10",
      pairHint: `${format(price / 10)} each`,
      preserveSizes: true,
    };
  }

  const named = namedPackSize(product);
  if (named && named > 1) {
    return namedPackInfo(product, named, format);
  }

  if (isEventosTeePack(product)) {
    return namedPackInfo(product, EVENTOS_TEE_PACK_SIZE, format);
  }

  if (isMultipack(product)) {
    return {
      isAssortment: true,
      packSize: null,
      label: "Multipack",
      pairHint: null,
      kind: "multipack",
    };
  }

  if (isWholesaleHeadwearPack(product) || isWholesaleBallPack(product)) {
    return {
      isAssortment: true,
      packSize: null,
      label: "Wholesale pack",
      pairHint: null,
      kind: "wholesale-pack",
    };
  }

  // Runtime fallback when products.json has no sellAs: a row whose only
  // sizes are S-codes (S\d\d) is a surtido box, not a wearable size.
  return inferredCurveAssortment(product);
}

type LabelChoice = { key: string; params: AssortmentLabelParams | null };

function badgeChoice(product: Product, info: AssortmentInfo): LabelChoice | null {
  if (isRecordedApparelPack(product) && info.packSize && info.packSize > 1) {
    return { key: "product.packOfUnit", params: packUnitParams(product, info.packSize) };
  }
  if (info.packSize === 10 && info.preserveSizes && isTrainingBibPack(product)) {
    return { key: "product.packOf10", params: null };
  }
  if (info.kind === "pack") return { key: "product.pack", params: null };
  if (info.kind === "assortment") {
    if (surtidoCurveSizes(product)) return { key: "product.assortment", params: null };
    if (info.packSize && info.packSize > 1) {
      return { key: "product.assortmentNamed", params: unitParams(product, info.packSize) };
    }
    return { key: "product.assortmentPack", params: null };
  }
  if (info.kind === "multipack") {
    if (info.packSize && info.packSize > 1) {
      return { key: "product.multipackNamed", params: unitParams(product, info.packSize) };
    }
    return { key: "product.multipack", params: null };
  }
  if (info.packSize && info.packSize > 1) {
    return { key: "product.packNamed", params: unitParams(product, info.packSize) };
  }
  if (info.kind === "wholesale-pack") return { key: "product.wholesalePack", params: null };
  return null;
}

function titleChoice(product: Product, info: AssortmentInfo): LabelChoice | null {
  if (isRecordedApparelPack(product) && info.packSize && info.packSize > 1) {
    return { key: "product.packOfUnit", params: packUnitParams(product, info.packSize) };
  }
  if (info.kind === "assortment" && surtidoCurveSizes(product)) {
    return { key: "product.assortment", params: null };
  }
  if (info.packSize && info.packSize > 1) {
    if (info.kind === "assortment") {
      return { key: "product.assortmentNamed", params: unitParams(product, info.packSize) };
    }
    if (info.kind === "multipack") {
      return { key: "product.multipackNamed", params: unitParams(product, info.packSize) };
    }
    return { key: "product.titlePackNamed", params: { n: info.packSize } };
  }
  if (info.kind === "multipack") return { key: "product.multipack", params: null };
  if (info.kind === "assortment") return { key: "product.assortmentPack", params: null };
  if (info.kind === "pack") return { key: "product.pack", params: null };
  return null;
}

/** Count printed on the product page: agreed curve count, otherwise the stored pack size. */
function shownPairCount(product: Product, info: AssortmentInfo): number | null {
  if (info.kind === "assortment") {
    const lines = surtidoPackLines(product);
    const agreed =
      lines.length > 0 && lines.every((line) => line.pairs && line.pairs === lines[0].pairs)
        ? lines[0].pairs
        : null;
    if (agreed && agreed > 1) return agreed;
  }
  if (info.packSize && info.packSize > 1) return info.packSize;
  return null;
}

function titleSuffixFor(choice: LabelChoice | null, t: TFunction): string | null {
  if (!choice) return null;
  const inner = renderAssortmentLabel(choice.key, choice.params, t, null);
  return inner ? ` · ${inner}` : null;
}

/**
 * Badge, pair count, pack flag, title suffix, and assortment size labels.
 * The website and the catalog API both call this.
 */
export function clientAssortment(product: Product): ClientAssortment {
  const info = getAssortment(product);
  if (!info) return { ...SINGLE_ASSORTMENT, sizes: [] };
  const badge = badgeChoice(product, info);
  const title = titleChoice(product, info);
  const sizes: ClientAssortmentSize[] = [];
  const seen = new Set<string>();
  for (const size of sizeNames(product)) {
    if (seen.has(size)) continue;
    seen.add(size);
    const row = sizeLabelChoice(product, size);
    if (row) sizes.push(row);
  }
  return {
    label: renderAssortmentLabel(badge?.key ?? null, badge?.params ?? null, en, info.label),
    pairCount: shownPairCount(product, info),
    isPack: true,
    kind: info.kind ?? "pack",
    labelKey: badge?.key ?? null,
    labelParams: badge?.params ?? null,
    titleSuffix: titleSuffixFor(title, en),
    titleKey: title?.key ?? null,
    titleParams: title?.params ?? null,
    sizes,
  };
}

export function assortmentCopy(
  product: Product,
  t: TFunction,
  format: (nad: number) => string,
) {
  const info = getAssortment(product, format);
  if (!info) return null;
  const view = clientAssortment(product);
  const label = renderAssortmentLabel(view.labelKey, view.labelParams, t, view.label) ?? info.label;
  if (info.packSize === 10 && info.preserveSizes && isTrainingBibPack(product)) {
    return {
      ...info,
      label,
      pairHint: t("product.aboutEach", { amount: format((product.price || product.unitPrice || 0) / 10) }),
    };
  }
  // Explicit pack-policy packs first: badge is exactly Pack / Assortment /
  // Multipack and no per-unit math is ever shown (supplier unit figures are
  // never our selling price). Must precede the generic packSize branch below,
  // which divides price by pack size for detected (non-explicit) packs.
  if (info.kind === "pack") {
    return {
      ...info,
      label,
      pairHint: null,
    };
  }
  if (info.kind === "assortment") {
    // Listing tiles use one word: ASSORTMENT. Pair counts and the
    // EU size split belong on the product page and the hover, per code.
    return {
      ...info,
      label,
      pairHint: null,
    };
  }
  if (info.kind === "multipack") {
    return {
      ...info,
      label,
      pairHint: null,
    };
  }
  if (info.packSize && info.packSize > 1) {
    const footwear = isFootwearSku(product);
    const price = product.price || product.unitPrice || 0;
    return {
      ...info,
      label,
      pairHint: footwear
        ? t("product.aboutPair", { amount: format(price / info.packSize) })
        : t("product.aboutEach", { amount: format(price / info.packSize) }),
    };
  }
  if (info.kind === "wholesale-pack") {
    return {
      ...info,
      label,
      pairHint: null,
    };
  }
  // No remaining kind reaches here: footwear/apparel price-threshold
  // heuristics were removed, so packs are only named, multipack,
  // wholesale-pack, or explicit sell_as metadata.
  return null;
}

/**
 * Localized pack title suffix for render (cards, PDP, search).
 * Bake stores neutral base names only. This adds the pack wording in the
 * shopper's locale. Returns null when the product is not sold as a pack.
 */
export function packTitleSuffix(product: Product, t: TFunction): string | null {
  const view = clientAssortment(product);
  if (!view.titleKey) return null;
  const inner = renderAssortmentLabel(view.titleKey, view.titleParams, t, null);
  return inner ? ` · ${inner}` : null;
}
