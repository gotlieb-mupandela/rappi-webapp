#!/usr/bin/env node
/**
 * Apply a Joma portal crawl (scripts/joma-portal-crawl.mjs) to the shop catalog.
 *
 *   node scripts/joma-weekly-sync.mjs <crawl.json> [--write] [--report out.json]
 *
 * Dry run by default. With --write it updates data/products.json and
 * data/size-master.json:
 *   - On the portal: per-size stock from "Stock disponible", stockQty/totalQty,
 *     available = stock > 0. Packs whose portal sizes do not cover the shop's
 *     box sizes are left as they are.
 *   - Not on the portal any more: every size set to 0, available false, and
 *     listed in data/joma-dropped-codes.json unless --keep-unlisted-visible
 *     marks it sold out and removes it from the hidden list.
 *   - No usable photo: the portal photo is used.
 * Prices, names, descriptions and folders are never changed here.
 * Portal products the shop does not have yet (in stock only) go to the report's
 * `newProducts` list, to be added by hand or by the weekly agent.
 *
 * Codes in crawl.unknownCodes (searches that never answered, see
 * scripts/joma-weekly-verify.mjs) are never treated as "not on Joma": those
 * shop products are left exactly as they are, and stay hidden only if they
 * already were.
 *
 * Refuses to write when the crawl looks broken: more than
 * JOMA_MAX_FAILED_RATIO (default 0.05) of portal collections failed, or more
 * than JOMA_MAX_DROP_RATIO (default 0.15) of in-stock shop products would
 * drop to zero.
 */
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const catalogPath = path.join(root, "data", "products.json");
const masterPath = path.join(root, "data", "size-master.json");
const hiddenPath = path.join(root, "data", "hidden-pack-codes.json");
const droppedPath = path.join(root, "data", "joma-dropped-codes.json");

const args = process.argv.slice(2);
const crawlPath = args.find((a) => !a.startsWith("--"));
const write = args.includes("--write");
const keepUnlistedVisible = args.includes("--keep-unlisted-visible");
const reportIdx = args.indexOf("--report");
const reportPath = reportIdx >= 0 ? args[reportIdx + 1] : null;
const maxDropRatio = Number(process.env.JOMA_MAX_DROP_RATIO || 0.15);
const maxFailedRatio = Number(process.env.JOMA_MAX_FAILED_RATIO || 0.05);
if (!crawlPath) {
  console.error("Usage: node scripts/joma-weekly-sync.mjs <crawl.json> [--write] [--report out.json]");
  process.exit(1);
}

const crawl = JSON.parse(fs.readFileSync(crawlPath, "utf8"));
const catalog = JSON.parse(fs.readFileSync(catalogPath, "utf8"));
const master = fs.existsSync(masterPath) ? JSON.parse(fs.readFileSync(masterPath, "utf8")) : {};
const hidden = new Set(fs.existsSync(hiddenPath) ? JSON.parse(fs.readFileSync(hiddenPath, "utf8")) : []);
const droppedBefore = new Set(fs.existsSync(droppedPath) ? JSON.parse(fs.readFileSync(droppedPath, "utf8")) : []);
const unknown = new Set(crawl.unknownCodes || []);
const confirmedMissing = new Set([
  ...(crawl.notOnPortal || []),
  ...(crawl.verify?.confirmedDropped || []),
]);

const portal = new Map(crawl.products.map((p) => [p.code, p]));
const baseOf = (c) => c.match(/^(.*)\.P\d+$/)?.[1] ?? (c.endsWith("V") ? c.slice(0, -1) : c);
const isPack = (p) => Boolean(p.sellAs) || Number(p.packSize) > 1;
const stockOf = (p) => (p.sizes || []).reduce((a, s) => a + (Number(s.stock) || 0), 0);
const usableImage = (p) =>
  [p.imageUrl, ...(p.images || [])].some((u) => typeof u === "string" && /^https?:\/\//.test(u) && !/no-image|placeholder/i.test(u));

/** Shop code -> portal row: exact, else the base of a pack code (X.P6, XV). */
function portalRowFor(code) {
  if (portal.has(code)) return portal.get(code);
  const base = code.match(/^(.*)\.P\d+$/)?.[1] ?? (code.endsWith("V") ? code.slice(0, -1) : null);
  return base && portal.has(base) ? portal.get(base) : null;
}

const report = {
  crawledAt: crawl.crawledAt,
  portalProducts: crawl.products.length,
  shopProducts: catalog.length,
  updated: 0,
  unchanged: 0,
  restocked: [],
  soldOut: [],
  goneFromPortal: [],
  madeVisibleSoldOut: [],
  packsLeftAlone: [],
  unknownLeftAlone: [],
  imagesFixed: [],
  stillNoImage: [],
  newProducts: [],
};

const known = new Set();
// Shop codes Joma no longer lists: hidden from the site (lib/visibility.ts).
const dropped = [];
let sellableBefore = 0;
for (const p of catalog) {
  const row = portalRowFor(p.code);
  const before = { stock: stockOf(p), available: p.available !== false };
  if (row) known.add(row.code);
  if (!row && (unknown.has(p.code) || unknown.has(baseOf(p.code)) ||
      (keepUnlistedVisible && !confirmedMissing.has(p.code) && !confirmedMissing.has(baseOf(p.code))))) {
    // The portal search never answered for this code: change nothing.
    report.unknownLeftAlone.push(p.code);
    if (droppedBefore.has(p.code)) dropped.push(p.code);
    continue;
  }
  if (before.available) sellableBefore += 1;

  if (row) {
    const portalSizes = new Map(row.sizes.map((s) => [s.size, s.stock]));
    if (isPack(p)) {
      const shopSizes = (p.sizes || []).map((s) => s.size);
      const covered = shopSizes.length > 0 && shopSizes.every((s) => portalSizes.has(s));
      if (!covered) {
        report.packsLeftAlone.push(p.code);
        continue;
      }
      p.sizes = shopSizes.map((size) => ({ size, stock: portalSizes.get(size) ?? 0 }));
    } else if (row.sizes.length === 1 && p.sizes?.length === 1 && p.sizes[0].size !== row.sizes[0].size) {
      // One-size item whose label was fixed by hand (e.g. ONE, portal says S07): keep the label.
      p.sizes = [{ size: p.sizes[0].size, stock: row.sizes[0].stock }];
    } else if (row.sizes.length) {
      p.sizes = row.sizes.map((s) => ({ size: s.size, stock: s.stock }));
      p.sizeOptions = row.sizes.map((s) => s.size);
    } else {
      p.sizes = (p.sizes || []).map((s) => ({ ...s, stock: 0 }));
    }
  } else {
    p.sizes = (p.sizes || []).map((s) => ({ ...s, stock: 0 }));
    if (before.stock > 0 || before.available) report.goneFromPortal.push(p.code);
    if (!keepUnlistedVisible) dropped.push(p.code);
    else if (droppedBefore.has(p.code) && !hidden.has(p.code) && Number(p.price) > 0) {
      report.madeVisibleSoldOut.push(p.code);
    }
  }

  const qty = stockOf(p);
  p.stockQty = qty;
  p.totalQty = qty;
  const sellable = qty > 0 && !hidden.has(p.code) && Number(p.price) > 0;
  p.available = sellable;

  if (!usableImage(p)) {
    if (row?.image) {
      p.imageUrl = row.image;
      p.images = [row.image, ...(p.images || []).filter(Boolean)];
      report.imagesFixed.push(p.code);
    } else if (p.available) {
      report.stillNoImage.push(p.code);
    }
  }

  master[p.code] = {
    ...(master[p.code] || {}),
    sizes: (p.sizes || []).map((s) => s.size),
    qty,
    perSize: Object.fromEntries((p.sizes || []).map((s) => [s.size, s.stock])),
  };

  if (!before.available && p.available) report.restocked.push(p.code);
  else if (before.available && !p.available && row) report.soldOut.push(p.code);
  if (before.stock !== qty || before.available !== p.available) report.updated += 1;
  else report.unchanged += 1;
}

for (const row of crawl.products) {
  if (known.has(row.code) || row.qty <= 0) continue;
  report.newProducts.push({
    code: row.code,
    title: row.title,
    paths: row.paths,
    offerUsd: row.offerUsd,
    listUsd: row.listUsd,
    image: row.image,
    sizes: row.sizes,
    qty: row.qty,
  });
}

const wasInStock = report.soldOut.length + report.goneFromPortal.length;
const dropRatio = wasInStock / Math.max(1, sellableBefore);
const problems = [];
const failedCount = crawl.failedCollections?.length || 0;
if (failedCount > Math.max(1, Number(crawl.collections) || 0) * maxFailedRatio) {
  problems.push(`${failedCount} of ${crawl.collections} portal collections failed to load`);
}
if (dropRatio > maxDropRatio) problems.push(`${wasInStock} products would drop out of stock (${(dropRatio * 100).toFixed(1)}%)`);

const summary = {
  updated: report.updated,
  unchanged: report.unchanged,
  restocked: report.restocked.length,
  soldOut: report.soldOut.length,
  goneFromPortal: report.goneFromPortal.length,
  madeVisibleSoldOut: report.madeVisibleSoldOut.length,
  packsLeftAlone: report.packsLeftAlone.length,
  unknownLeftAlone: report.unknownLeftAlone.length,
  imagesFixed: report.imagesFixed.length,
  stillNoImage: report.stillNoImage.length,
  newProducts: report.newProducts.length,
  hiddenAsDropped: dropped.length,
  problems,
};
if (reportPath) fs.writeFileSync(reportPath, JSON.stringify({ summary, ...report }, null, 1));
console.log(JSON.stringify(summary, null, 2));

if (!write) process.exit(problems.length ? 2 : 0);
if (problems.length && process.env.JOMA_FORCE !== "1") {
  console.error("Not writing: the crawl looks broken. Set JOMA_FORCE=1 after checking it by hand.");
  process.exit(2);
}
fs.writeFileSync(catalogPath, JSON.stringify(catalog));
fs.writeFileSync(masterPath, JSON.stringify(master));
fs.writeFileSync(droppedPath, `${JSON.stringify(dropped.sort())}\n`);
console.error("Wrote data/products.json, data/size-master.json and data/joma-dropped-codes.json");
