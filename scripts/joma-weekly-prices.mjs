#!/usr/bin/env node
// Price verified Joma products with the same policy used in the catalog price audit.
// Dry by default. Only the weekly runner supplies --write inside its private worktree.
import fs from "node:fs";
import path from "node:path";
import { retailNadFromSupplierUsd as nad, supplierUsd } from "../lib/retail-nad.mjs";

const [verifiedPath, baselinePath, reportPath] = process.argv.slice(2);
if (!reportPath) throw new Error("Usage: joma-weekly-prices.mjs <verified> <baseline> <report> [--write]");
const write = process.argv.includes("--write");
const root = path.join(import.meta.dirname, "..");
const read = (file) => JSON.parse(fs.readFileSync(file, "utf8"));
const data = (file) => path.join(root, "data", file);
const save = (file, value) => fs.writeFileSync(file, JSON.stringify(value) + "\n");
const catalog = read(data("products.json"));
const crawl = read(verifiedPath);
const dropped = new Set(read(data("joma-dropped-codes.json")));
const unknown = new Set(crawl.unknownCodes || []);
const fix = read(data("b2c-price-fix-data.json"));
const mapBFile = read(data("b2c-map-b.json"));
const supplierFile = read(data("supplier-usd.json"));
const mapB = mapBFile.prices;
const apparel = new Map(read(data("apparel-assortments.json")).products.map((row) => [row.code, row]));
const supplier = new Map(supplierFile.products.map((row) => [row.code, row]));
const overrides = new Map(fix.pack_price_overrides.map((row) => [row.code, row]));
const hiddenPacks = new Set([
  ...fix.hidden_packs.map((row) => row.code),
  ...read(data("hidden-pack-codes.json")),
]);
const portal = new Map(crawl.products.map((row) => [row.code, row]));
const priorPortal = new Map(read(baselinePath).products.map((row) => [row.code, row]));

// Literal NAD asserts hard-coded in scripts/check-pack-prices.mjs: never touch.
const HARDCODED = new Set([
  "400855.220", "401955.215", "401955.216", "401955.217", "400089.100", "400089.200",
  "400056.100", "400360.100", "101686.010", "101686.200", "400356.308", "TI41800B5101",
  "SGOMES2623", "SGOMES2601", "RR500W2602", "BF111JS2629V",
]);
// Unit-retail NADs the guard forbids on pack override rows.
const UNIT_NAD = new Set([215, 117, 176, 98, 78, 128, 74, 64]);

const text = (p) => [p.displayName, p.name, p.title, p.item, p.subcategory].join(" ");
function isPadel(p) {
  if (p.category === "padel") return "category padel";
  if (/padel/i.test(p.subcategory || "")) return `subcategory ${p.subcategory}`;
  const t = text(p);
  if (/\b(padel|paddle)\b/i.test(t)) return "padel/paddle in name";
  if (p.category === "balls-bags" && /pickleball/i.test(t)) return "pickleball racket/bag/ball (N$950 racket floor)";
  return null;
}
const isCurve = (s) => /^S\d{2}$/i.test(String(s));
const policyTags = (code) =>
  [
    overrides.has(code) && "pack_override",
    hiddenPacks.has(code) && "hidden_pack",
    code in mapB && "map_b",
    supplier.has(code) && "supplier_usd",
    apparel.has(code) && "apparel_assortment",
  ].filter(Boolean);

const changes = [];
const suspect = [];
const padel = [];
const deepSale = [];
for (const p of catalog) {
  if (dropped.has(p.code) || unknown.has(p.code)) continue;
  const base = {
    code: p.code,
    name: p.displayName || p.name,
    category: p.category,
    subcategory: p.subcategory,
    oldPrice: p.price,
    oldUnitPrice: p.unitPrice,
    stockQty: Number(p.stockQty ?? 0),
    available: p.available !== false,
    sellAs: p.sellAs || null,
    packSize: p.packSize ?? null,
    policy: policyTags(p.code),
  };
  const row = portal.get(p.code);
  if (!row) continue;
  const usd = supplierUsd(row.offerUsd, row.listUsd);
  const crawlInfo = { listUsd: row.listUsd, offerUsd: row.offerUsd, crawlSizes: row.sizes.map((s) => s.size) };

  const padelWhy = isPadel(p);
  if (padelWhy) {
    padel.push({ ...base, reason: padelWhy, usd, wouldBe: usd ? nad(usd) : null, ...crawlInfo });
    continue;
  }
  const flag = (kind, reason, extra = {}) =>
    suspect.push({ ...base, kind, reason, usd, ...extra, ...crawlInfo });

  if (usd == null) {
    flag("missing", "crawl row has no list or offer USD");
    continue;
  }

  const N = p.packSize || overrides.get(p.code)?.pack_size || apparel.get(p.code)?.pack_size || null;
  const isPack = Boolean(p.sellAs) || N > 1 || overrides.has(p.code) || apparel.has(p.code);
  const sale = row.listUsd > 0 && row.offerUsd > 0 && row.listUsd > row.offerUsd;
  const usedOffer = row.offerUsd > 0;
  const allCurve = row.sizes.length > 0 && row.sizes.every((s) => isCurve(s.size));

  let newPrice;
  let effUsd;
  let rule;
  if (!isPack) {
    effUsd = usd;
    newPrice = nad(usd);
    rule = `single: ${usedOffer ? "offer" : "list"} USD${sale ? " (Joma sale, list " + row.listUsd + ")" : ""}`;
  } else {
    // Which USD does the pack price derive from? The portal shows a box (curve) price
    // for most packs, but a per-piece price for some. Pick the reading that already
    // explains the current price; otherwise box for curve sizes, piece x N for real sizes.
    const boxNad = nad(usd);
    const unitNad = N ? nad(usd * N) : null;
    let reading;
    const previous = priorPortal.get(p.code);
    const previousUsd = previous && supplierUsd(previous.offerUsd, previous.listUsd);
    const knownPackUsd = Number(supplier.get(p.code)?.usd);
    if (unitNad != null && knownPackUsd > 0 && previousUsd > 0 &&
        Math.abs(knownPackUsd - previousUsd * N) <= 0.01 && Math.abs(knownPackUsd - previousUsd) > 0.01) reading = "unit";
    else if (previousUsd > 0 && Math.abs(nad(previousUsd) - p.price) <= 1) reading = "box";
    else if (unitNad != null && previousUsd > 0 && Math.abs(nad(previousUsd * N) - p.price) <= 1) reading = "unit";
    else if (Math.abs(boxNad - p.price) <= 1) reading = "box";
    else if (unitNad != null && Math.abs(unitNad - p.price) <= 1) reading = "unit";
    else if (allCurve || !N) reading = "box";
    else reading = "unit";
    effUsd = reading === "box" ? usd : Math.round(usd * N * 100) / 100;
    newPrice = reading === "box" ? boxNad : unitNad;
    rule =
      reading === "box"
        ? `pack: box ${usedOffer ? "offer" : "list"} USD${sale ? " (Joma sale, list " + row.listUsd + ")" : ""}`
        : `pack: piece ${usedOffer ? "offer" : "list"} USD ${usd} x ${N}${sale ? " (Joma sale)" : ""}`;
  }

  if (newPrice === p.price) continue;
  const ratio = p.price > 0 ? newPrice / p.price : Infinity;
  const entry = { ...base, newPrice, usd: effUsd, rule, ratio: Math.round(ratio * 1000) / 1000 };

  if (HARDCODED.has(p.code)) {
    flag("guard-locked", "literal NAD hard-coded in scripts/check-pack-prices.mjs", { newPrice, ratio: entry.ratio });
    continue;
  }
  if (hiddenPacks.has(p.code) || !(p.price > 0)) {
    flag("hidden-or-unpriced", "hidden pack or price 0 in catalog; not repriced", { newPrice });
    continue;
  }
  if (usd >= 1000 && ratio > 20) {
    flag("bad-usd", `portal USD ${usd} is ~1000x too high (decimal/format error on the portal)`, { newPrice, ratio: entry.ratio });
    continue;
  }
  if (!isPack && allCurve && ratio < 1 / 3) {
    flag("box-vs-unit", "crawl sizes are box curves (Sxx) but our row is a single item; USD is per piece of a box we price differently", { newPrice, ratio: entry.ratio });
    continue;
  }
  if (!isPack && ratio < 1 / 3 && !sale) {
    const k = p.price / nad(usd);
    flag("box-vs-unit", `our price is ~${k.toFixed(1)}x the portal piece price: we likely priced a box/pair pack as a single item`, { newPrice, ratio: entry.ratio });
    continue;
  }
  if (ratio > 3 || ratio < 1 / 3) {
    const listNad = rule.includes(" x ") ? nad(row.listUsd * N) : nad(row.listUsd);
    if (sale && Math.abs(listNad - p.price) <= 1) {
      // Genuine Joma clearance (list still matches our price), but beyond the 1/3 rule.
      deepSale.push(entry);
      flag("deep-sale", `Joma clearance offer ${row.offerUsd} vs list ${row.listUsd} (${Math.round((1 - ratio) * 100)}% off). Beyond the one-third limit`, { newPrice, ratio: entry.ratio });
    } else {
      flag("ratio", `change ${entry.ratio}x is beyond 3x / one third`, { newPrice, ratio: entry.ratio });
    }
    continue;
  }
  if (!isPack && ratio > 2 && !sale) {
    flag("ratio", `single item more than doubles (${entry.ratio}x) with no list price on the portal; verify unit vs minimum-order pricing`, { newPrice, ratio: entry.ratio });
    continue;
  }
  const listNadNow = row.listUsd > 0 ? (rule.includes(" x ") ? nad(row.listUsd * N) : nad(row.listUsd)) : null;
  if (isPack && !(sale && listNadNow != null && Math.abs(listNadNow - p.price) <= 1)) {
    // Curve boxes: a ratio equal to a pair-count ratio (12/8, 8/12, 12/10 ...) means the
    // portal priced a different curve/box size of the same code, not a price change.
    const PAIR_RATIOS = [12 / 8, 8 / 12, 12 / 10, 10 / 12, 10 / 8, 8 / 10, 2, 0.5, 8 / 6, 6 / 8, 12 / 6, 6 / 12];
    const hit = PAIR_RATIOS.find((x) => Math.abs(ratio / x - 1) < 0.03);
    if (hit) {
      flag(
        "box-size",
        `no sale on the portal and price moves exactly by a pair-count ratio (${ratio.toFixed(2)}x ~ ${hit.toFixed(3)}): portal box is likely a different curve/pair count than ours (packSize ${N ?? "unknown"}; ours ${(p.sizeOptions || []).join(",")}, portal ${row.sizes.map((s) => s.size).join(",")})`,
        { newPrice, ratio: entry.ratio },
      );
      continue;
    }
  }
  if (overrides.has(p.code) && UNIT_NAD.has(newPrice)) {
    flag("guard-locked", `new pack NAD ${newPrice} is on the guard's forbidden unit-NAD list`, { newPrice });
    continue;
  }
  if (Math.abs(newPrice - p.price) <= 1) entry.rule += " (N$1 rounding snap)";
  changes.push(entry);
}

// Policy-file patches needed so scripts/check-pack-prices.mjs keeps passing.
const policyPatches = { pack_price_overrides: {}, map_b: {}, supplier_usd: {} };
for (const c of changes) {
  if (overrides.has(c.code)) policyPatches.pack_price_overrides[c.code] = c.newPrice;
  if (c.code in mapB) policyPatches.map_b[c.code] = c.newPrice;
  if (supplier.has(c.code)) {
    const row = portal.get(c.code);
    // supplier-usd rows are the USD the price comes from (pack USD for packs).
    const rec = { ...supplier.get(c.code), code: c.code, list_usd: undefined, offer_usd: undefined };
    const piece = c.rule.includes(" x ");
    const mult = piece ? c.packSize || overrides.get(c.code)?.pack_size || apparel.get(c.code)?.pack_size : 1;
    const r2 = (x) => Math.round(x * mult * 100) / 100;
    if (row.listUsd > 0) rec.list_usd = r2(row.listUsd);
    if (row.offerUsd > 0) rec.offer_usd = r2(row.offerUsd);
    rec.usd = supplierUsd(rec.offer_usd, rec.list_usd);
    if (nad(rec.usd) !== c.newPrice) throw new Error(`supplier patch mismatch ${c.code}`);
    policyPatches.supplier_usd[c.code] = rec;
  }
}


const byCode = new Map(changes.map((change) => [change.code, change]));
const summary = {
  changed: changes.length,
  increases: changes.filter((row) => row.newPrice > row.oldPrice).length,
  decreases: changes.filter((row) => row.newPrice < row.oldPrice).length,
  suspect: suspect.length,
  protectedPadel: padel.length,
};
save(reportPath, { summary, changes, suspect, deepSale });
if (write && changes.length) {
  for (const row of catalog) {
    const change = byCode.get(row.code);
    if (!change) continue;
    row.price = change.newPrice;
    row.unitPrice = change.newPrice;
  }
  save(data("products.json"), catalog);
  if (Object.keys(policyPatches.pack_price_overrides).length) {
    for (const row of fix.pack_price_overrides) {
      if (Object.hasOwn(policyPatches.pack_price_overrides, row.code)) row.pack_nad = policyPatches.pack_price_overrides[row.code];
    }
    fs.writeFileSync(data("b2c-price-fix-data.json"), JSON.stringify(fix, null, 2) + "\n");
  }
  if (Object.keys(policyPatches.map_b).length) {
    Object.assign(mapBFile.prices, policyPatches.map_b);
    fs.writeFileSync(data("b2c-map-b.json"), JSON.stringify(mapBFile, null, 2) + "\n");
  }
  if (Object.keys(policyPatches.supplier_usd).length) {
    supplierFile.products = supplierFile.products.map((row) => policyPatches.supplier_usd[row.code] ?? row);
    fs.writeFileSync(data("supplier-usd.json"), JSON.stringify(supplierFile, null, 2) + "\n");
  }
}
console.log(JSON.stringify(summary));
