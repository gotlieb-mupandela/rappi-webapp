/**
 * One rule for "is this Joma code a box / assortment / pack, what pack size,
 * and what does the site print". Pure: no file or network access.
 *
 * Mirrors lib/assortment.ts (clientAssortment) and the pack policy that
 * scripts/bake-catalog.ts enforces. scripts/check-assortment-parity.ts runs
 * this rule on every catalog row and fails when it disagrees with the site,
 * so the two cannot drift silently.
 *
 * Input (all optional except one of catalog / crawl):
 *   catalog   catalog-shaped row (products.json shape, or a draft new row)
 *   crawl     Joma crawl row { code, title, sizes:[{size}] } (fills gaps)
 *   recorded  data/apparel-assortments.json row for this code { pack_size, curves }
 *   policy    data/b2c-price-fix-data.json pack_price_overrides row { sell_as, pack_size }
 *
 * Output: null for a single item, otherwise
 *   { sellAs, packSize, kind, badge, titleSuffix, source }
 *   sellAs/packSize  what products.json must store (null = runtime-detected, store nothing)
 *   badge            English card badge (site AssortmentBadge)
 *   titleSuffix      English title suffix, e.g. " · Pack of 12 pcs" (or null)
 *   source           which branch decided it
 */

// ---- shared regexes, copied from lib/assortment.ts -------------------------
const NAMED_PACK = /\bpack(?:\s+of)?\s+(\d+)\b/i;
const BOX_OF = /\bbox of\s+(\d+)\b/i;
const MULTIPACK_RE = /\bmultipack\b/i;
const EVENTOS_PACK_CODE = /^105463\./i;
const EVENTOS_NAME_RE = /\beventos\b/i;
const EVENTOS_TEE_RE = /\b(t-?shirts?|tees?)\b/i;
const NOT_EVENTOS_PACK_RE = /\b(sack|bag|backpack)\b/i;
export const EVENTOS_TEE_PACK_SIZE = 25;
const EVENTOS_TEE_PACK_THRESHOLD_NAD = 2000;
const WHOLESALE_THRESHOLD_NAD = 1000;

const BIB_CODE = /^101686\./i;
const TRAINING_BIB_RE = /\b(training bibs?|petos(?:\s+de\s+entrenamiento|\s+entrenamiento)?)\b/i;
const NOT_BIB_PACK_RE = /\b(gps bib|crono bib|myskin)\b/i;

const FOOTWEAR_NAME = /\b(sneaker|sandal|barefoot|shoe|boot|cleat|spike|trainer|footwear)\b/i;
const NOT_FOOTWEAR =
  /\b(shoe bag|bag|backpack|shirt|t-shirt|short|bermuda|jacket|sweat|pant|tight|legging|bra|sock|dress|skirt|glove|cap|hat)\b/i;
const FOOTBALL_SURFACE = /\b(turf|firm ground|soft ground|artificial grass|futsal|indoor)\b/i;
const SOCK_RE = /\b(socks?|calcet(?:ines|in)?)\b/i;
const HEADWEAR_RE = /\b(caps?|hats?|visors?|beanies?)\b/i;
const HEADWEAR_NOT = /\bscrum\b/i;
const BALL_RE = /\b(balls?|bal[oó]n)\b/i;
const BALL_NOT = /\b(bag|backpack|pants)\b/i;

const EU_SHOE_SIZE = /^(?:2[8-9]|[3-4]\d|5[0-2])(?:\.5)?$/;
const SURTIDO_CODE = /^S\d{2}$/i;
const SHOE_HINT =
  /\b(boot|shoe|sneaker|futsal|turf|barefoot|trainer|firm ground|artificial grass|soft ground|indoor|cleat)\b/i;
const NOT_SURTIDO_BOX =
  /\b(bags?|bolsas?|socks?|calcet(?:ines|in)?|bibs?|shirts?|t-shirts?|tees?|polos?|shorts?|bermudas?|jackets?|pants?|tights?|leggings?|hoodies?|gloves?|caps?|hats?|hangers?|masks?|wristbands?|calves|calf)\b/i;

/** Confirmed curve code -> pairs (lib/assortment.ts CURVE_PAIRS). */
export const CURVE_PAIRS = {
  S05: 12, S08: 8, S09: 12, S10: 12, S11: 12, S12: 8, S16: 12, S22: 8, S23: 12,
  S24: 12, S25: 8, S26: 12, S27: 12, S28: 12, S32: 12, S35: 8,
};

const SHOE_SUBS = new Set([
  "sneakers", "running-shoes", "trail-running", "court-shoes", "tennis-shoes", "padel-shoes",
  "pickleball-shoes", "handball-shoes", "badminton-shoes", "basketball-shoes", "outdoor-shoes",
  "hockey-shoes", "volleyball-shoes", "comfort-shoes", "flow", "joma-flow", "summer-shoes", "forloz",
  "boots", "futsal", "turf", "football-fg", "football-ag", "football-sg", "sandals", "barefoot",
  "kids-shoes", "training-shoes", "shoes",
]);

// ---- helpers ---------------------------------------------------------------
function blob(p) {
  return [p.displayName, p.name, p.title, p.item, p.sheetCategory].filter(Boolean).join(" ");
}
const priceOf = (p) => Number(p.price) || Number(p.unitPrice) || 0;
const codeOf = (p) => String(p.code ?? "");
const sizesOf = (p) =>
  p.sizeOptions?.length ? p.sizeOptions.map(String) : (p.sizes ?? []).map((s) => String(s.size));

function isBall(p) {
  if (p.subcategory === "balls") return true;
  const t = blob(p);
  return !BALL_NOT.test(t) && BALL_RE.test(t);
}
function isHeadwear(p) {
  if (p.subcategory === "caps") return true;
  const t = blob(p);
  return !HEADWEAR_NOT.test(t) && HEADWEAR_RE.test(t);
}
function isSock(p) {
  return p.subcategory === "socks" || SOCK_RE.test(blob(p));
}
export function isFootwear(p) {
  if (isBall(p)) return false;
  if (p.subcategory === "bags" || /\bshoe bags?\b/i.test(blob(p))) return false;
  if (p.category === "shoes" || SHOE_SUBS.has(p.subcategory)) return true;
  const t = blob(p);
  if (NOT_FOOTWEAR.test(t) && !FOOTWEAR_NAME.test(t)) return false;
  if (FOOTWEAR_NAME.test(t)) return true;
  if (p.category === "football" && FOOTBALL_SURFACE.test(t)) return true;
  const code = codeOf(p);
  if (!code.includes(".") && /^[A-Z]/i.test(code)) {
    return !/\b(ball|wristband|bag|sock|bib|glove|cap|hat)\b/i.test(t);
  }
  return false;
}
function isTrainingBib(p) {
  if (BIB_CODE.test(codeOf(p))) return true;
  const t = blob(p);
  if (!TRAINING_BIB_RE.test(t) || NOT_BIB_PACK_RE.test(t)) return false;
  return (p.sizeOptions ?? []).some((s) => /^S0\d$/i.test(s));
}
function isEventosTee(p) {
  if (EVENTOS_PACK_CODE.test(codeOf(p))) return true;
  const t = blob(p);
  if (!EVENTOS_NAME_RE.test(t) || !EVENTOS_TEE_RE.test(t) || NOT_EVENTOS_PACK_RE.test(t)) return false;
  return priceOf(p) >= EVENTOS_TEE_PACK_THRESHOLD_NAD;
}
function namedPackSize(p) {
  const t = blob(p);
  const m = t.match(NAMED_PACK) ?? t.match(BOX_OF);
  return m ? Number(m[1]) : null;
}

/** Footwear box whose every size is a curve code (S28), never a wearable size. */
export function surtidoCurveSizes(p) {
  if (isTrainingBib(p)) return null;
  const t = blob(p);
  if (NOT_SURTIDO_BOX.test(t)) return null;
  if (p.subcategory === "socks" || p.subcategory === "tees") return null;
  const code = codeOf(p);
  const shoe =
    p.category === "shoes" ||
    SHOE_SUBS.has(p.subcategory) ||
    (SHOE_HINT.test(t) && !/\bindoor gym\b/i.test(t)) ||
    (!code.includes(".") && /^[A-Z]/i.test(code));
  if (!shoe) return null;
  const sizes = p.sizeOptions ?? [];
  if (!sizes.length || sizes.some((s) => EU_SHOE_SIZE.test(s))) return null;
  if (!sizes.every((s) => SURTIDO_CODE.test(s))) return null;
  return sizes;
}

/** Locked pair count when every curve code is known and they agree, else null. */
export function lockedCurvePairs(sizes) {
  const votes = [];
  for (const s of sizes) {
    const n = CURVE_PAIRS[String(s).toUpperCase()];
    if (!n) return null;
    votes.push(n);
  }
  return votes.length && new Set(votes).size === 1 ? votes[0] : null;
}

/** Merge a crawl row under a catalog row so a draft new product can be judged. */
function rowFrom(catalog, crawl) {
  if (!catalog && !crawl) return null;
  const base = { ...(catalog ?? {}) };
  if (crawl) {
    base.code ??= crawl.code;
    if (!base.title && !base.displayName && !base.name) base.title = crawl.title;
    if (!base.sizeOptions?.length && !base.sizes?.length) {
      base.sizeOptions = (crawl.sizes ?? []).map((s) => s.size);
    }
  }
  return base;
}

// ---- stored flags (what products.json should hold) -------------------------
function storedFlags(p, recorded, policy) {
  if (recorded?.pack_size > 1) {
    return { sellAs: "assortment", packSize: recorded.pack_size, source: "apparel-assortments" };
  }
  let sellAs = p.sellAs ?? null;
  let packSize = p.packSize ?? null;
  let source = sellAs ? "catalog" : null;
  if (policy?.sell_as) {
    sellAs = policy.sell_as;
    source = "pack-policy";
  }
  if (policy && Object.prototype.hasOwnProperty.call(policy, "pack_size")) {
    packSize = policy.pack_size > 1 ? policy.pack_size : null;
    source ??= "pack-policy";
  }
  if (!sellAs) {
    const curve = surtidoCurveSizes({ ...p, sellAs, packSize });
    if (curve) return { sellAs: "assortment", packSize: lockedCurvePairs(curve), source: "surtido-curve" };
  }
  return sellAs || packSize ? { sellAs, packSize: packSize > 1 ? packSize : null, source } : null;
}

// ---- site wording (mirrors badgeChoice / titleChoice) -----------------------
function info(p, recorded) {
  const n = p.packSize ?? null;
  if (p.sellAs === "multipack") return { kind: "multipack", packSize: n > 1 ? n : null, fallback: "Multipack" };
  if (p.sellAs === "assortment") return { kind: "assortment", packSize: n > 1 ? n : null };
  if (p.sellAs) return { kind: "pack", packSize: n > 1 ? n : null };
  if (isTrainingBib(p)) return { kind: undefined, packSize: 10, bib: true };
  const named = namedPackSize(p);
  if (named > 1) return { kind: "named", packSize: named };
  if (isEventosTee(p)) return { kind: "named", packSize: EVENTOS_TEE_PACK_SIZE, source: "eventos" };
  if (MULTIPACK_RE.test(blob(p))) return { kind: "multipack", packSize: null };
  if ((isHeadwear(p) || isBall(p)) && priceOf(p) >= WHOLESALE_THRESHOLD_NAD) {
    return { kind: "wholesale-pack", packSize: null };
  }
  const curve = surtidoCurveSizes(p);
  if (curve) return { kind: "assortment", packSize: lockedCurvePairs(curve), source: "surtido-curve" };
  return null;
}

function wording(p, i, recorded) {
  const n = i.packSize;
  const has = n && n > 1;
  const recordedPack = Boolean(recorded?.curves?.length) && has;
  const packUnit = isBall(p) || isHeadwear(p) ? "pcs" : isSock(p) || isFootwear(p) ? "pairs" : "pcs";
  const unit = isFootwear(p) ? "pairs" : "pcs";
  const curve = i.kind === "assortment" && surtidoCurveSizes(p);
  let badge = null;
  let title = null;
  if (recordedPack) badge = title = `Pack of ${n} ${packUnit}`;
  else {
    if (i.bib) badge = "Pack of 10";
    else if (i.kind === "pack") badge = "Pack";
    else if (i.kind === "assortment") badge = curve ? "Assortment" : has ? `Assortment · ${n} ${unit}` : "Assortment pack";
    else if (i.kind === "multipack") badge = has ? `Multipack · ${n} ${unit}` : "Multipack";
    else if (has) badge = `Pack · ${n} ${unit}`;
    else if (i.kind === "wholesale-pack") badge = "Wholesale pack";

    if (curve) title = "Assortment";
    else if (has) {
      if (i.kind === "assortment") title = `Assortment · ${n} ${unit}`;
      else if (i.kind === "multipack") title = `Multipack · ${n} ${unit}`;
      else title = `Pack of ${n}`;
    } else if (i.kind === "multipack") title = "Multipack";
    else if (i.kind === "assortment") title = "Assortment pack";
    else if (i.kind === "pack") title = "Pack";
  }
  return { badge, titleSuffix: title ? ` · ${title}` : null };
}

/**
 * The rule. See the header for input and output.
 * @param {any} [input] { catalog, crawl, recorded, policy } or a crawl row
 * @param {...any} rest positional form: catalogRow, recorded, policy
 * @returns {{sellAs: string|null, packSize: number|null, kind: string, badge: string|null, titleSuffix: string|null, source: string} | null}
 */
export function jomaAssortmentRule(input = {}, ...rest) {
  // Also accepts rule(crawlRow, catalogRow, recorded?, policy?).
  const positional = input && typeof input.code === "string";
  const { catalog = null, crawl = null, recorded = null, policy = null } = positional
    ? { crawl: input, catalog: rest[0] ?? null, recorded: rest[1] ?? null, policy: rest[2] ?? null }
    : input;
  const p = rowFrom(catalog, crawl);
  if (!p) return null;
  const stored = storedFlags(p, recorded, policy);
  const row = { ...p, sellAs: stored?.sellAs ?? null, packSize: stored?.packSize ?? null };
  const i = info(row, recorded);
  if (!i) return null;
  const { badge, titleSuffix } = wording(row, i, recorded);
  return {
    sellAs: stored?.sellAs ?? null,
    packSize: stored?.sellAs ? (stored.packSize ?? null) : null,
    kind: i.bib ? "pack" : (i.kind ?? "pack"),
    badge,
    titleSuffix,
    source: stored?.source ?? i.source ?? (i.bib ? "training-bib" : i.kind),
  };
}

/**
 * True when a single S01-S99 style size with no pack decision needs a human
 * (scripts/pack-label-guard.mjs refuses to publish these unless allowlisted).
 */
export function needsPackReview(row, allowCodes = new Set()) {
  const sizes = sizesOf(row);
  if (sizes.length !== 1 || !/^S(0[1-9]|[1-9][0-9])$/i.test(sizes[0])) return false;
  if (allowCodes.has(codeOf(row))) return false;
  return jomaAssortmentRule({ catalog: row }) === null;
}

/** Build the lookup maps once from the data files' parsed JSON. */
export function ruleInputs({ apparelAssortments, priceFix }) {
  return {
    recorded: new Map((apparelAssortments?.products ?? []).map((r) => [r.code, r])),
    policy: new Map((priceFix?.pack_price_overrides ?? []).map((r) => [r.code, r])),
  };
}

/**
 * Box record for an unrecorded colour, copied from its recorded sibling
 * colours only when the evidence is unanimous: same 6-digit Joma style, every
 * size is S\d\d, every recorded sibling has the same pack size and the same
 * Joma USD as this code, and each of this code's size codes has one identical
 * curve across all siblings. Otherwise null (send to review, never guess).
 * @param {{ code: string, sizeOptions?: string[], sizes?: {size: string}[] }} row
 * @param {Iterable<any>} recordedRows apparel-assortments.json products
 * @param {(code: string) => number|null} usdOf Joma offer (else list) USD
 */
export function siblingRecordedBox(row, recordedRows, usdOf) {
  const code = codeOf(row);
  const sizes = sizesOf(row);
  if (!code.includes(".") || !sizes.length || !sizes.every((s) => SURTIDO_CODE.test(s))) return null;
  const base = code.split(".")[0];
  const sibs = [...recordedRows].filter((r) => r.code !== code && r.code.split(".")[0] === base);
  if (!sibs.length) return null;
  const packSizes = new Set(sibs.map((r) => r.pack_size));
  const usd = usdOf(code);
  if (packSizes.size !== 1 || usd == null || sibs.some((r) => usdOf(r.code) !== usd)) return null;
  const curves = [];
  for (const size of sizes) {
    const seen = new Set(sibs.map((r) => JSON.stringify((r.curves ?? []).find((c) => c.size === size) ?? null)));
    if (seen.size !== 1 || seen.has("null")) return null;
    curves.push(JSON.parse([...seen][0]));
  }
  return { code, pack_size: [...packSizes][0], curves, siblings: sibs.map((r) => r.code) };
}

/**
 * Rule bound to the pack data, so callers cannot forget the recorded box list
 * (without it, recorded packs get "Assortment · N" instead of "Pack of N").
 *   const rule = makeJomaAssortmentRule({ apparelAssortments, priceFix });
 *   rule(crawlRow, catalogRow)  or  rule({ crawl, catalog })
 */
export function makeJomaAssortmentRule(data) {
  const { recorded, policy } = ruleInputs(data);
  const usdOf = data.usdOf ?? null;
  /** @param {any} [input] @param {any} [catalogRow] */
  return (input = {}, catalogRow = null) => {
    const positional = input && typeof input.code === "string";
    const crawl = positional ? input : input.crawl ?? null;
    const catalog = positional ? catalogRow : input.catalog ?? null;
    const code = catalog?.code ?? crawl?.code;
    let rec = recorded.get(code) ?? null;
    let sibling = null;
    const row = rowFrom(catalog, crawl);
    if (!rec && usdOf && row && !row.sellAs && !policy.has(code)) {
      sibling = siblingRecordedBox(row, recorded.values(), usdOf);
      rec = sibling;
    }
    const out = jomaAssortmentRule({ crawl, catalog, recorded: rec, policy: policy.get(code) });
    if (out && sibling) {
      out.source = "sibling-box";
      out.recordedRow = { code, pack_size: sibling.pack_size, curves: sibling.curves };
      out.evidence = { siblings: sibling.siblings };
    }
    return out;
  };
}

export default jomaAssortmentRule;
