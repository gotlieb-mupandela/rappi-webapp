#!/usr/bin/env node
/**
 * Build catalog rows for Joma portal products the shop does not have yet.
 *
 *   node scripts/joma-build-new-products.mjs <crawl.json> [--out DIR] [--apply]
 *
 * Needs the shop's TypeScript libs (category rules, surtido boxes), so it
 * re-runs itself under `npx tsx` when started with plain node.
 *
 * New = a crawl code that no catalog code maps to (exact, or the base of a
 * pack code X.P6 / XV) and that is not in data/joma-dropped-codes.json.
 *
 * Writes to --out (default tmp/joma-new-products):
 *   rows.json     new data/products.json rows, same shape as existing rows
 *   folders.json  { folderCollectionOrder: {folderKey: [codes to append]},
 *                   productFolders: {productId: [folder keys incl. ancestors]},
 *                   placement: {code: how it was placed} }
 *   policy.json   pack policy additions the rows need to pass the guards
 *                 (b2c-price-fix-data pack_price_overrides, apparel-assortments,
 *                 non-pack-allowlist)
 *   held.json     unpriced boxes (added at price 0, available false, with a
 *                 pack_nad 0 policy row so the pack guard accepts them)
 *   new-codes.json [{code, inStock, isAssortment, packSize}], in-stock first
 *   report.md     counts and everything uncertain
 *
 * --apply also merges rows + folders + policy into data/*.json in this repo.
 * Then run `npm run bake:catalog` and the guards. Existing rows are never changed.
 *
 * Row rules (all learned from existing rows, see report.md):
 *   title/name    portal title without the supplier word, + " · code"
 *   displayName   word casing copied from existing titles (GOALKEEPER -> Goalkeeper,
 *                 colours and model names stay upper)
 *   item          "<Joma collection label> [n]", n = products in that portal list;
 *                 sheetCategory = item
 *   category/subcategory/hubs  lib/classify (same as bake)
 *   gender        from the portal roots (Woman / Man / Junior / kids ages)
 *   price         lib/retail-nad: round(USD x 18 x 1.45), offer over list. Box rows
 *                 carry the box USD (the portal price of an S01..S99 row is the box).
 *                 Padel / pickleball rackets: N$950 floor (Pro Iconic N$1,200).
 *   packs         footwear boxes (every size S01..S99): lib/assortment surtido rule,
 *                 pair count only from a confirmed curve. Dotted-code boxes: copy a
 *                 sibling colour's audited pack data, else a policy row with no
 *                 piece count (count is not on the portal).
 *   available     stock > 0 and price > 0. No USD -> price 0, available false
 *                 (boxes too: flagged as packs, pack_nad 0 policy row).
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const self = fileURLToPath(import.meta.url);
const root = path.resolve(path.dirname(self), "..");

if (!process.env.JOMA_NEW_PRODUCTS_TSX) {
  const npx = process.platform === "win32" ? "npx.cmd" : "npx";
  const run = spawnSync(npx, ["tsx", self, ...process.argv.slice(2)], {
    stdio: "inherit",
    cwd: root,
    shell: process.platform === "win32",
    env: { ...process.env, JOMA_NEW_PRODUCTS_TSX: "1" },
  });
  process.exit(run.status ?? 1);
}

const { retailNadFromSupplierUsd, supplierUsd } = await import("../lib/retail-nad.mjs");
const { withStorefrontMerchandising } = await import("../lib/classify.ts");
const { jomaAssortmentRule, ruleInputs, needsPackReview } = await import("./lib/joma-assortment-rule.mjs");
const { isCatalogPack } = await import("./pack-label-guard.mjs");

// ---------- args ----------
const args = process.argv.slice(2);
const crawlPath = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--out");
const outIdx = args.indexOf("--out");
const outDir = path.resolve(outIdx >= 0 ? args[outIdx + 1] : path.join(root, "tmp", "joma-new-products"));
const apply = args.includes("--apply");
if (!crawlPath) {
  console.error("Usage: node scripts/joma-build-new-products.mjs <crawl.json> [--out DIR] [--apply]");
  process.exit(1);
}

const dataPath = (f) => path.join(root, "data", f);
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const crawl = readJson(path.resolve(crawlPath));
const catalog = readJson(dataPath("products.json"));
const dropped = new Set(readJson(dataPath("joma-dropped-codes.json")));
const fco = readJson(dataPath("folder-collection-order.json"));
const meta = readJson(dataPath("joma-folder-meta.json"));
const apparelAssortments = readJson(dataPath("apparel-assortments.json"));
const allowlist = readJson(dataPath("non-pack-allowlist.json"));
const priceFix = readJson(dataPath("b2c-price-fix-data.json"));
const today = new Date().toISOString().slice(0, 10);

// ---------- which crawl codes are new ----------
const portal = new Map(crawl.products.map((p) => [p.code, p]));
const packBase = (c) => c.match(/^(.*)\.P\d+$/)?.[1] ?? (c.endsWith("V") ? c.slice(0, -1) : null);
const used = new Set();
for (const p of catalog) {
  if (portal.has(p.code)) used.add(p.code);
  else {
    const base = packBase(p.code);
    if (base && portal.has(base)) used.add(base);
  }
}
const catalogCodes = new Set(catalog.map((p) => p.code));
const catalogIds = new Set(catalog.map((p) => p.id));
const fresh = crawl.products.filter((r) => !used.has(r.code) && !dropped.has(r.code) && !catalogCodes.has(r.code));

// ---------- naming ----------
const SUPPLIER_WORD = /\bjoma\b/gi;
const clean = (s) => String(s || "").replace(SUPPLIER_WORD, " ").replace(/\s+/g, " ").trim();

/** Word casing exactly as existing rows turn portal titles into displayName. */
const casing = new Map();
const hyphenPart = new Map();
{
  const votes = new Map();
  for (const p of catalog) {
    const t = String(p.title || "").replace(/ · .*$/, "").split(/\s+/);
    const d = String(p.displayName || "").split(/\s+/);
    if (t.length !== d.length) continue;
    t.forEach((w, i) => {
      if (!w || w.toLowerCase() !== d[i].toLowerCase()) return;
      const m = votes.get(w) || new Map();
      m.set(d[i], (m.get(d[i]) || 0) + 1);
      votes.set(w, m);
    });
  }
  for (const [w, m] of votes) casing.set(w, [...m].sort((a, b) => b[1] - a[1])[0][0]);
  // parts of hyphenated words (NAVY-WHITE -> Navy-White), used only for unseen hyphen words
  const partVotes = new Map();
  for (const [w, m] of votes) {
    if (!w.includes("-")) continue;
    const parts = w.split("-");
    for (const [d, n] of m) {
      const dp = d.split("-");
      if (dp.length !== parts.length) continue;
      parts.forEach((p, i) => {
        const pm = partVotes.get(p) || new Map();
        pm.set(dp[i], (pm.get(dp[i]) || 0) + n);
        partVotes.set(p, pm);
      });
    }
  }
  for (const [w, m] of partVotes) hyphenPart.set(w, [...m].sort((a, b) => b[1] - a[1])[0][0]);
}
function displayWord(w) {
  if (casing.has(w)) return casing.get(w);
  if (w.includes("-")) return w.split("-").map((part) => hyphenPart.get(part) ?? casing.get(part) ?? part).join("-");
  return w;
}
const displayNameOf = (title) => title.split(/\s+/).map(displayWord).join(" ");

const PRICE_BRACKET = /^\d+(\.\d+)?\s*-\s*\d/;
const pathCount = new Map();
for (const r of crawl.products) for (const p of r.paths || []) pathCount.set(p, (pathCount.get(p) || 0) + 1);
const realPaths = (r) => (r.paths || []).filter((p) => !p.startsWith("("));
function primaryPath(r) {
  const paths = realPaths(r);
  return (
    paths.find((p) => !/^Outlet\b/i.test(p) && !PRICE_BRACKET.test(p.split(" > ").pop())) ||
    paths.find((p) => !PRICE_BRACKET.test(p.split(" > ").pop())) ||
    paths[0] ||
    null
  );
}
function itemLabel(r) {
  const p = primaryPath(r);
  if (!p) return "Other [1]";
  let label = clean(p.split(" > ").pop()) || clean(p.split(" > ").slice(-2, -1)[0]) || "Other";
  // Footwear FW27 calls padel "Paddle"; classify reads "paddle" as rackets. Shop wording is Padel.
  if (/^Footwear\b/i.test(p)) label = label.replace(/\bpaddle\b/gi, "Padel");
  return `${label} [${pathCount.get(p) || 1}]`;
}

// ---------- gender from portal roots ----------
const KIDS_ROOT = /^(1-4 years|6-10 years|12-14 year (boy|girl)|Junior)\b/i;
function audienceOfPath(p) {
  const s = p.split(" > ");
  if (KIDS_ROOT.test(s[0])) return "kids";
  if (/^(Textiles FW27|Teamwear 2027)$/i.test(s[0])) {
    if (/^kids$/i.test(s[1])) return "kids";
    if (/^women$/i.test(s[1])) return "women";
    if (/^men$/i.test(s[1])) return "men";
    return null;
  }
  if (/^Footwear FW27$/i.test(s[0])) {
    const leaf = s.slice(1).join(" ").toLowerCase();
    if (/\b(junior|schoolwear)\b/.test(leaf)) return "kids";
    if (/\bwoman\b/.test(leaf)) return "women";
    if (/\bman\b/.test(leaf)) return "men";
    return null;
  }
  if (/^Woman$/i.test(s[0])) return "women";
  if (/^Man$/i.test(s[0])) return "men";
  return null;
}
function genderOf(r) {
  const seen = new Set();
  let neutral = 0;
  for (const p of realPaths(r)) {
    const a = audienceOfPath(p);
    if (a) seen.add(a);
    else neutral += 1;
  }
  if (seen.size === 1 && !neutral) return [...seen][0];
  if (seen.size === 1 && seen.has("kids") && /^J[A-Z]/.test(r.code)) return "kids";
  if (!seen.size && /^J[A-Z]/.test(r.code) && !r.code.includes(".")) return "kids";
  return "unisex";
}

// ---------- seed category (classify falls back to it) ----------
const finalCategoryByPath = new Map();
{
  const votes = new Map();
  const catByCode = new Map(catalog.map((p) => [p.code, p.category]));
  for (const r of crawl.products) {
    const c = catByCode.get(r.code);
    if (!c) continue;
    for (const p of r.paths || []) {
      const m = votes.get(p) || new Map();
      m.set(c, (m.get(c) || 0) + 1);
      votes.set(p, m);
    }
  }
  for (const [p, m] of votes) finalCategoryByPath.set(p, [...m].sort((a, b) => b[1] - a[1])[0][0]);
}
const isShoeCode = (code) => !code.includes(".") && /^[A-Z]/i.test(code);
function seedCategory(r) {
  const p = primaryPath(r);
  return (p && finalCategoryByPath.get(p)) || (isShoeCode(r.code) ? "shoes" : "sportswear");
}

// ---------- rows ----------
const STYLE = /^S\d{2}$/i;
const RACKET = /\b(paddle|padel|pickleball)\b/i;
const NOT_RACKET = /\b(bag|backpack|cover|grip|overgrip|balls?|shoes?|sneakers?|cap|visor|wristband|t-shirt|shirt|shorts?|skirt|socks?)\b/i;
function racketFloor(row) {
  const t = `${row.title} ${row.subcategory}`;
  if (row.subcategory !== "rackets" && !/\bracket\b/i.test(t)) return 0;
  if (!RACKET.test(t) || NOT_RACKET.test(row.title.replace(/ · .*$/, ""))) return 0;
  return /\bpro iconic\b/i.test(t) ? 1200 : 950;
}

const rows = [];
const noPrice = [];
const floored = [];
for (const r of fresh) {
  const title = clean(r.title) || r.code;
  const item = itemLabel(r);
  const sizes = (r.sizes || []).length
    ? r.sizes.map((s) => ({ size: String(s.size).trim(), stock: Math.max(0, Math.trunc(Number(s.stock) || 0)) }))
    : [{ size: "ONE SIZE", stock: Math.max(0, Math.trunc(Number(r.qty) || 0)) }];
  const qty = sizes.reduce((a, s) => a + s.stock, 0);
  const usd = supplierUsd(r.offerUsd, r.listUsd);
  const price = usd != null ? retailNadFromSupplierUsd(usd) : 0;
  // Full-size photo: the catalog never stores Joma `_large` thumbs (lib/media.ts, check:merch).
  const image = r.image && /^https?:\/\//.test(r.image) ? r.image.replace(/_large(?=\.(jpe?g|png|webp)(\?|$))/i, "") : "";
  const seed = {
    id: r.code.replace(/[./]/g, "-"),
    code: r.code,
    item,
    title: `${title} · ${r.code}`,
    name: `${title} · ${r.code}`,
    displayName: displayNameOf(title),
    category: seedCategory(r),
    subcategory: "general",
    gender: genderOf(r),
    price,
    unitPrice: price,
    currency: "NAD",
    sheetCategory: item,
    totalQty: qty,
    stockQty: qty,
    badge: null,
    sizeOptions: sizes.map((s) => s.size),
    sizes,
    imageUrl: image,
    images: image ? [image] : [],
    available: false,
    description: "",
  };
  const merch = withStorefrontMerchandising({ ...seed });
  const row = { ...seed, category: merch.category, subcategory: merch.subcategory };
  if (merch.hubs?.length) row.hubs = merch.hubs;
  const floor = racketFloor(row);
  if (floor && row.price > 0 && row.price < floor) {
    floored.push({ code: row.code, from: row.price, to: floor });
    row.price = row.unitPrice = floor;
  }
  if (!(row.price > 0)) noPrice.push(row.code);
  row._usd = usd;
  row._paths = realPaths(r);
  rows.push(row);
}

// ---------- packs ----------
// The shared rule (scripts/lib/joma-assortment-rule.mjs, owned by the assortments
// work) decides sellAs / packSize. This script only feeds it data:
//  - recorded: a sibling colour's audited box (same base code, same S-size set)
//    is proposed as this colour's data/apparel-assortments.json row;
//  - allowlist: a sibling colour on data/non-pack-allowlist.json makes this one single too.
// Boxes the rule cannot decide are NOT guessed: they go to review.json, not rows.json.
const ruleIn = ruleInputs({ apparelAssortments, priceFix });
const allowSet = new Set(allowlist.codes);
const catalogByBase = new Map();
for (const p of catalog) {
  if (!p.code.includes(".")) continue;
  const b = p.code.split(".")[0];
  if (!catalogByBase.has(b)) catalogByBase.set(b, []);
  catalogByBase.get(b).push(p);
}
const policy = { pack_price_overrides: [], apparel_assortments: [], non_pack_allowlist: [] };
const held = [];
const review = [];
const packNotes = [];
const sameSizes = (a, b) => a.length === b.length && a.every((s, i) => s === b[i]);
const kept = [];
for (const row of rows) {
  const box = row.sizeOptions.length > 0 && row.sizeOptions.every((s) => STYLE.test(s));
  const unpriced = !(row.price > 0);
  let recorded = ruleIn.recorded.get(row.code) ?? null;
  let allowlisted = allowSet.has(row.code);
  if (box && !recorded && !allowlisted && row.code.includes(".")) {
    const sibs = catalogByBase.get(row.code.split(".")[0]) || [];
    const boxSizes = (s, a) => (Array.isArray(a.curves) ? a.curves.map((c) => c.size) : s.sizeOptions || []);
    const auditedSib = sibs.find((s) => {
      const a = ruleIn.recorded.get(s.code);
      return a && a.pack_size > 1 && sameSizes([...boxSizes(s, a)].sort(), [...row.sizeOptions].sort());
    });
    const singleSib = sibs.find((s) => allowSet.has(s.code));
    if (auditedSib) {
      const a = ruleIn.recorded.get(auditedSib.code);
      recorded = a.curves ? { code: row.code, pack_size: a.pack_size, curves: a.curves } : { code: row.code, pack_size: a.pack_size };
      // Audited assortments must be listed (check-pack-labels); price-0 rows never are,
      // so those carry the flags through the pack_nad 0 policy row below instead.
      if (!unpriced) policy.apparel_assortments.push(recorded);
      packNotes.push(`${row.code} ${row.displayName}: assortment of ${a.pack_size}, box data copied from sibling colour ${auditedSib.code} (same box sizes)`);
    } else if (singleSib) {
      allowlisted = true;
      policy.non_pack_allowlist.push(row.code);
      packNotes.push(`${row.code} ${row.displayName}: single item like sibling colour ${singleSib.code} (non-pack allowlist)`);
    }
  }
  const res = jomaAssortmentRule({ catalog: row, crawl: portal.get(row.code), recorded, policy: ruleIn.policy.get(row.code) });
  if (res?.sellAs) {
    row.sellAs = res.sellAs;
    row.packSize = res.packSize ?? null;
  }
  row._rule = res;
  if (box && !res && !allowlisted) {
    review.push({
      code: row.code,
      name: row.displayName,
      sizes: row.sizeOptions.join(" "),
      stock: row.stockQty,
      price: row.price,
      usd: row._usd,
      paths: row._paths,
      reason: needsPackReview(row, allowSet)
        ? "single S01-S99 size, rule has no pack decision (pack-label guard refuses it unlabelled)"
        : "every size is a box code S01-S99 but the rule calls it single: price would be a box price on a single item",
    });
    continue;
  }
  // Unpriced packs: the pack guard only accepts a price-0 assortment when the policy lists it.
  if (unpriced && row.sellAs) {
    policy.pack_price_overrides.push({
      code: row.code,
      name: row.name,
      pack_nad: 0,
      pack_size: row.packSize ?? null,
      sell_as: row.sellAs,
      source: `new Joma product ${today}: no USD on the portal, price 0 until Joma prices it`,
    });
    held.push({ code: row.code, name: row.displayName, sizes: row.sizeOptions.join(" "), stock: row.stockQty });
  }
  row.available = row.stockQty > 0 && row.price > 0;
  kept.push(row);
}

// ---------- folders ----------
const parentOf = new Map(meta.map((m) => [m.key, m.parent]));
const labelOf = new Map(meta.map((m) => [m.key, m.label]));
const chainOf = (key) => {
  const out = [];
  const guard = new Set();
  for (let cur = key; cur && !guard.has(cur); cur = parentOf.get(cur)) {
    guard.add(cur);
    out.push(cur);
  }
  return out;
};
const keysOfCode = new Map();
for (const [k, codes] of Object.entries(fco)) {
  for (const c of codes) {
    if (!keysOfCode.has(c)) keysOfCode.set(c, new Set());
    keysOfCode.get(c).add(k);
  }
}
// Which portal path fills each folder: compare the folder's codes with each
// portal list (catalog codes the crawl also has). Identical lists explain each other.
const crawlOurs = crawl.products.filter((r) => catalogCodes.has(r.code));
const pathSize = new Map();
const overlap = new Map(); // key -> Map(path -> n)
const keySize = new Map();
for (const r of crawlOurs) {
  const keys = keysOfCode.get(r.code) || new Set();
  for (const p of r.paths || []) pathSize.set(p, (pathSize.get(p) || 0) + 1);
  for (const k of keys) {
    keySize.set(k, (keySize.get(k) || 0) + 1);
    let m = overlap.get(k);
    if (!m) overlap.set(k, (m = new Map()));
    for (const p of r.paths || []) m.set(p, (m.get(p) || 0) + 1);
  }
}
const keysOfPath = new Map();
for (const [k, m] of overlap) {
  const ks = keySize.get(k);
  const scored = [...m].map(([p, n]) => [p, (2 * n) / (ks + pathSize.get(p))]);
  const best = Math.max(...scored.map((s) => s[1]));
  if (best < 0.6) continue;
  for (const [p, f1] of scored) {
    if (f1 < Math.max(0.6, best * 0.95) || p.startsWith("(")) continue;
    if (!keysOfPath.has(p)) keysOfPath.set(p, new Set());
    keysOfPath.get(p).add(k);
  }
}
const OUTLETISH = /outlet|previous|price-\d/i;
const isOutletKey = (k) => chainOf(k).some((x) => OUTLETISH.test(x) || /outlet|previous season/i.test(labelOf.get(x) || ""));

// Season folders the shop tree does not have yet (Footwear FW27, Textiles FW27,
// Teamwear 2027, new club seasons): file them on the matching existing folder.
const norm = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\b(fw|ss)\d{2}\b|\b\d{2}\/\d{2}\b|\b20\d\d\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const childrenOf = new Map();
for (const m of meta) {
  if (!m.parent) continue;
  if (!childrenOf.has(m.parent)) childrenOf.set(m.parent, []);
  childrenOf.get(m.parent).push(m.key);
}
const rootOf = (k) => chainOf(k).pop();
const subtree = (k, out = []) => {
  out.push(k);
  for (const c of childrenOf.get(k) || []) subtree(c, out);
  return out;
};
const FOOT_MAN = new Set(meta.filter((m) => !m.parent && !m.key.startsWith("wf-") && !m.key.startsWith("kids-") && FOOT_ROOTS_HINT(m.key)).map((m) => m.key));
function FOOT_ROOTS_HINT(key) {
  // Man footwear roots are the keys the Woman footwear tree clones with "wf-".
  return meta.some((m) => m.key === `wf-${key}`) || key === "jp-9b2937fd25" || key === "footwear-outlet";
}
const FOOTWEAR_SPORT = [
  [/^(football|soccer)$/, "football-surfaces"],
  [/^futsal$/, "futsal"],
  [/^turf$/, "turf"],
  [/^running$/, "running"],
  [/^trail$/, "trail-running"],
  [/^tennis$/, "tennis"],
  [/^(paddle|padel)$/, "padel-shoes"],
  [/^pickleball$/, "pickleball"],
  [/^handball$/, "handball-shoes"],
  [/^basket(ball)?$/, "basketball-shoes"],
  [/^volley(ball)?$/, "volleyball-shoes"],
  [/^(outdoor|trekking)$/, "outdoor-shoes"],
  [/^comfort( x .*)?$/, "comfort"],
  [/^sneakers$/, "sneakers"],
  [/^lifestyle$/, "lifestyle-shoes"],
  [/^barefoot( x .*)?$/, "barefoot"],
  [/^gym$/, "jp-9b2937fd25"],
  [/^special product$/, "special-editions"],
  [/^footshape$/, "comfort"],
];
const KIDS_FOOT = {
  "football-surfaces": "kids-football",
  futsal: "kids-futsal",
  turf: "kids-turf",
  running: "kids-running",
  "trail-running": "kids-trail",
  tennis: "jp-9278477793",
  "padel-shoes": "jp-9278477793",
  "basketball-shoes": "kids-basketball",
  comfort: "kids-comfort",
  barefoot: "kids-barefoot",
  sneakers: "kids-urban",
  "lifestyle-shoes": "kids-urban",
  "outdoor-shoes": "kids-trail",
};
const exists = (k) => labelOf.has(k);
function footwearSeasonKeys(row, segs) {
  // segs: ["Footwear FW27", "Comfort woman"] or [..., "Barefoot", "Barefoot junior", "Sport"]
  const leaf = norm(segs[1]);
  let aud = null;
  let sport = leaf;
  const m = leaf.match(/^(.*?)\s*\b(man|woman|junior)\b\s*(.*)$/);
  if (m) {
    aud = m[2];
    sport = `${m[1]} ${m[3]}`.trim();
  }
  if (/^junior fashion$/.test(leaf)) return ["jp-4efa9de538"].filter(exists);
  if (/^schoolwear$/.test(leaf)) return ["kids-colegial"].filter(exists);
  if (!aud && segs[2]) {
    const sub = norm(segs[2]).match(/\b(man|woman|junior)\b/);
    if (sub) aud = sub[1];
  }
  if (!aud) aud = row.gender === "kids" ? "junior" : row.gender === "women" ? "woman" : row.gender === "men" ? "man" : null;
  const hit = FOOTWEAR_SPORT.find(([re]) => re.test(sport));
  if (!hit) return [];
  const man = hit[1];
  if (aud === "junior") return [KIDS_FOOT[man]].filter((k) => k && exists(k));
  const out = [];
  if (aud !== "woman") out.push(man);
  if (aud !== "man") out.push(man.startsWith("jp-") || man === "special-editions" ? null : `wf-${man}`);
  return out.filter((k) => k && exists(k));
}
// Apparel season collections: an existing leaf with the same collection name in
// the same audience tree (Man / Woman / Children), outlet and previous seasons excluded.
const APPAREL_ROOTS = {
  men: ["teamwear", "teamwear-pro-2026", "running-trail", "cycling", "racket-sports", "hiking-outdoor", "jp-916ee19d09", "aguila-line", "lifestyle-apparel", "resort", "beachwear", "underwear-brama", "athletes-combat", "elite-club"],
  women: ["teamwear-woman", "w-teamwear-pro-2026", "running-trail-woman", "w-cycling", "racket-sports-woman", "jp-772af1d537", "w-hiking-outdoor", "lifestyle-apparel-woman", "w-aguila-line", "w-resort", "w-beachwear", "underwear-brama-woman", "w-athletes-combat", "w-elite-club"],
  kids: ["kids-1-4", "kids-6-10", "kids-12-14-boy", "kids-12-14-girl"],
  kits: ["official-kits"],
  accessories: ["accessories"],
};
const leavesByName = new Map(); // tree -> Map(norm label -> [keys])
for (const [tree, roots] of Object.entries(APPAREL_ROOTS)) {
  const m = new Map();
  for (const r of roots) {
    if (!exists(r)) continue;
    for (const k of subtree(r)) {
      if (childrenOf.get(k)?.length || isOutletKey(k)) continue;
      const n = norm(labelOf.get(k));
      if (!n) continue;
      if (!m.has(n)) m.set(n, []);
      m.get(n).push(k);
    }
  }
  leavesByName.set(tree, m);
}
const GENERIC_NAME = new Set(["accessories", "training", "running", "football futsal", "pants", "set", "sets", "socks", "outlet", "kids", "men", "women", "new", "basics", "t shirt", "t shirts", "jackets", "shorts"]);
function apparelSeasonKeys(segs) {
  const top = segs[0];
  let tree = null;
  if (/^(Textiles FW27|Teamwear 2027)$/i.test(top)) {
    tree = /^women$/i.test(segs[1]) ? "women" : /^men$/i.test(segs[1]) ? "men" : /^kids$/i.test(segs[1]) ? "kids" : /^accessories$/i.test(segs[1]) ? "accessories" : null;
  } else if (/^(Official team collections|Committees and Federations)$/i.test(top)) tree = "kits";
  if (!tree) return [];
  // Teamwear goalkeeper has no season leaves in the shop: file on the GOALIE parent.
  if (/^Teamwear 2027$/i.test(top) && /^goalkeeper$/i.test(segs[2] || "")) {
    return [tree === "men" ? "tw-keeper" : tree === "women" ? "wtw-keeper" : null].filter((k) => k && exists(k));
  }
  const names = leavesByName.get(tree);
  for (let i = segs.length - 1; i >= 1; i--) {
    const n = norm(segs[i]);
    if (!n || GENERIC_NAME.has(n)) continue;
    const hit = names.get(n);
    if (hit?.length) return hit.slice(0, 4);
  }
  return [];
}

const placement = {};
const addCodes = {}; // folder key -> codes to append (portal order)
const sibKeys = (code) => {
  const out = new Set();
  const base = code.includes(".") ? code.split(".")[0] : null;
  const stem = !code.includes(".") ? code.match(/^([A-Z]+?)(S|W)\d{2}/)?.[1] : null;
  if (!base && !stem) return out;
  for (const [c, keys] of keysOfCode) {
    if (c === code) continue;
    if (base ? c.split(".")[0] !== base || !c.includes(".") : c.includes(".") || c.match(/^([A-Z]+?)(S|W)\d{2}/)?.[1] !== stem) continue;
    for (const k of keys) if (!isOutletKey(k)) out.add(k);
  }
  return out;
};
for (const row of kept) {
  const keys = new Set();
  const why = [];
  for (const p of row._paths) {
    const ks = keysOfPath.get(p);
    if (ks?.size) {
      for (const k of ks) keys.add(k);
      why.push(`portal list "${p}"`);
    }
  }
  for (const p of row._paths) {
    if (keysOfPath.has(p)) continue;
    const segs = p.split(" > ");
    const ks = /^Footwear FW27$/i.test(segs[0]) ? footwearSeasonKeys(row, segs) : apparelSeasonKeys(segs);
    if (ks.length) {
      for (const k of ks) keys.add(k);
      why.push(`season folder "${p}" -> ${ks.map((k) => labelOf.get(k)).join(", ")}`);
    }
  }
  if (!keys.size) {
    const ks = sibKeys(row.code);
    if (ks.size) {
      for (const k of ks) keys.add(k);
      why.push(`same model as existing colours`);
    }
  }
  placement[row.code] = { keys: [...keys], why: why.length ? why : ["no folder: portal path has no shop folder yet"], paths: row._paths };
  for (const k of keys) (addCodes[k] ||= []).push(row.code);
}
// product-folders.json entries, built like lib/folder-order (fco order, leaf + ancestors)
const productFolders = {};
const keyOrder = [...Object.keys(fco), ...Object.keys(addCodes).filter((k) => !(k in fco))];
for (const row of kept) {
  const mine = new Set(placement[row.code].keys);
  const out = [];
  for (const k of keyOrder) {
    if (!mine.has(k)) continue;
    for (const c of chainOf(k)) if (!out.includes(c)) out.push(c);
  }
  productFolders[row.id] = out;
}

// ---------- outputs ----------
const FIELD_ORDER = ["id", "code", "item", "title", "name", "displayName", "category", "subcategory", "gender", "price", "unitPrice", "currency", "sheetCategory", "totalQty", "stockQty", "badge", "sizeOptions", "sizes", "imageUrl", "images", "available", "description", "hubs", "sellAs", "packSize"];
const outRows = kept.map((row) => {
  const o = {};
  for (const f of FIELD_ORDER) if (f in row) o[f] = row[f];
  return o;
});
const dupIds = outRows.filter((r) => catalogIds.has(r.id));
if (dupIds.length) throw new Error(`id collision with catalog: ${dupIds.map((r) => r.id).join(", ")}`);
const labelSuspects = outRows.filter((r) => r.sizeOptions.length === 1 && STYLE.test(r.sizeOptions[0]) && !isCatalogPack(r) && !policy.non_pack_allowlist.includes(r.code));

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "rows.json"), JSON.stringify(outRows, null, 1) + "\n");
fs.writeFileSync(path.join(outDir, "folders.json"), JSON.stringify({ folderCollectionOrder: addCodes, productFolders, placement }, null, 1) + "\n");
fs.writeFileSync(path.join(outDir, "policy.json"), JSON.stringify(policy, null, 1) + "\n");
fs.writeFileSync(path.join(outDir, "held.json"), JSON.stringify(held, null, 1) + "\n");
fs.writeFileSync(path.join(outDir, "review.json"), JSON.stringify(review, null, 1) + "\n");
// Shared code list for the other Joma agents (media etc.): in-stock first.
// Every new code, including review ones (review: true = not in rows.json until a human decides).
const reviewSet = new Set(review.map((r) => r.code));
const newCodes = rows
  .map((r) => ({ code: r.code, inStock: r.stockQty > 0, isAssortment: Boolean(r.sellAs), packSize: r.packSize ?? null, ...(reviewSet.has(r.code) ? { review: true } : {}) }))
  .sort((a, b) => b.inStock - a.inStock || a.code.localeCompare(b.code));
fs.writeFileSync(path.join(outDir, "new-codes.json"), JSON.stringify(newCodes, null, 1) + "\n");

// report
const count = (list, f) => {
  const m = new Map();
  for (const x of list) m.set(f(x), (m.get(f(x)) || 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]);
};
const inStock = outRows.filter((r) => r.available);
const unplaced = outRows.filter((r) => !placement[r.code].keys.length);
const placedBy = count(outRows, (r) => {
  const w = placement[r.code].why.join(" ");
  return w.startsWith("no folder") ? "not placed" : /portal list/.test(w) ? (/season folder/.test(w) ? "portal list + season folder" : "portal list") : /season folder/.test(w) ? "season folder" : "same model";
});
const lines = [];
lines.push(`# New Joma products (${today})`, "");
lines.push(`Crawl: ${path.basename(crawlPath)} (${crawl.products.length} products)`);
lines.push(`New codes (not in catalog, not dropped): **${fresh.length}**. Rows built: **${outRows.length}**. Boxes sent to review (not in rows): **${review.length}**. Unpriced packs (pack_nad 0 policy rows): **${held.length}**.`, "");
lines.push("Pack flags come from the shared rule scripts/lib/joma-assortment-rule.mjs.", "");
lines.push(`- In stock and priced (available): **${inStock.length}**`);
lines.push(`- Sold out or no price (available false): **${outRows.length - inStock.length}**`);
lines.push(`- No USD price (price 0, never shown): **${outRows.filter((r) => !(r.price > 0)).length}**`);
lines.push(`- Packs / assortments: **${outRows.filter((r) => r.sellAs).length}** (${count(outRows.filter((r) => r.sellAs), (r) => `${r.sellAs}/${r.packSize ?? "count unknown"}`).map(([k, v]) => `${k}: ${v}`).join(", ")})`);
lines.push(`- Racket floor applied: ${floored.length ? floored.map((f) => `${f.code} ${f.from} -> ${f.to}`).join(", ") : "none needed"}`);
lines.push(`- Unlabelled single S01-S99 suspects left: ${labelSuspects.length}`, "");
lines.push("## By category (all / available)", "");
const byCat = count(outRows, (r) => r.category);
for (const [c, n] of byCat) lines.push(`- ${c}: ${n} / ${outRows.filter((r) => r.category === c && r.available).length}`);
lines.push("", "## By gender", "", ...count(outRows, (r) => r.gender).map(([k, v]) => `- ${k}: ${v}`));
lines.push("", "## Folder placement", "", ...placedBy.map(([k, v]) => `- ${k}: ${v}`));
lines.push(`- folders receiving codes: ${Object.keys(addCodes).length}`);
const unplacedPaths = count(unplaced.flatMap((r) => r.code && placement[r.code].paths.length ? placement[r.code].paths : ["(no portal folder)"]), (p) => p);
lines.push("", `### Not placed (${unplaced.length}): portal folders with no shop folder`, "", ...unplacedPaths.slice(0, 60).map(([k, v]) => `- ${k}: ${v}`));
lines.push("", `## Review: boxes the shared rule cannot decide (${review.length}, NOT in rows.json)`, "");
lines.push(...count(review, (r) => r.reason).map(([k, v]) => `- ${v}: ${k}`));
lines.push(`- in stock: ${review.filter((r) => r.stock > 0).length}`, "", ...review.map((r) => `- ${r.code} ${r.name} (${r.sizes}, stock ${r.stock}, N$${r.price})`));
lines.push("", "## Pack data copied from sibling colours (policy.json)", "", ...(packNotes.length ? packNotes.map((n) => `- ${n}`) : ["- none"]));
lines.push("", `## No USD price, added at price 0, available false (${noPrice.length})`, "");
for (const c of noPrice) {
  const r = outRows.find((x) => x.code === c);
  if (!r) continue; // in review.json
  lines.push(`- ${c} ${r.displayName} (stock ${r.stockQty}, sizes ${r.sizeOptions.join(" ")}${r.sellAs ? `, ${r.sellAs}` : ""})`);
}
lines.push("", "## In stock", "");
for (const r of inStock) lines.push(`- ${r.code} ${r.displayName}: N$${r.price}, stock ${r.stockQty}, ${r.category}/${r.subcategory}${r.sellAs ? `, ${r.sellAs}/${r.packSize ?? "?"}` : ""}, folders ${placement[r.code].keys.length}`);
fs.writeFileSync(path.join(outDir, "report.md"), lines.join("\n") + "\n");

// ---------- apply ----------
if (apply) {
  const next = [...catalog, ...outRows];
  fs.writeFileSync(dataPath("products.json"), JSON.stringify(next));
  const nextFco = { ...fco };
  for (const [k, codes] of Object.entries(addCodes)) {
    const list = [...(nextFco[k] || [])];
    for (const c of codes) if (!list.includes(c)) list.push(c);
    nextFco[k] = list;
  }
  fs.writeFileSync(dataPath("folder-collection-order.json"), JSON.stringify(nextFco, null, 1));
  const pf = readJson(dataPath("product-folders.json"));
  Object.assign(pf, productFolders);
  fs.writeFileSync(dataPath("product-folders.json"), `${JSON.stringify(pf)}\n`);
  if (policy.pack_price_overrides.length) {
    priceFix.pack_price_overrides.push(...policy.pack_price_overrides);
    fs.writeFileSync(dataPath("b2c-price-fix-data.json"), JSON.stringify(priceFix, null, 2) + "\n");
  }
  if (policy.apparel_assortments.length) {
    apparelAssortments.products.push(...policy.apparel_assortments);
    fs.writeFileSync(dataPath("apparel-assortments.json"), JSON.stringify(apparelAssortments, null, 2) + "\n");
  }
  if (policy.non_pack_allowlist.length) {
    allowlist.codes.push(...policy.non_pack_allowlist);
    fs.writeFileSync(dataPath("non-pack-allowlist.json"), JSON.stringify(allowlist, null, 2) + "\n");
  }
}

console.log(
  JSON.stringify(
    {
      newCodes: fresh.length,
      rows: outRows.length,
      available: inStock.length,
      noPrice: noPrice.length,
      held: held.length,
      review: review.length,
      packs: outRows.filter((r) => r.sellAs).length,
      policyRows: policy.pack_price_overrides.length + policy.apparel_assortments.length + policy.non_pack_allowlist.length,
      unplaced: unplaced.length,
      labelSuspects: labelSuspects.length,
      out: outDir,
      applied: apply,
    },
    null,
    1,
  ),
);
