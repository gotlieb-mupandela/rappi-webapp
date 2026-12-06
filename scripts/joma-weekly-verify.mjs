#!/usr/bin/env node
/**
 * Second opinion on a Joma crawl before it touches the shop. Compares the
 * crawl (after joma-portal-lookup.mjs) with last week's good crawl and the
 * shop catalog, then re-searches by code:
 *   - every shop code that would be newly dropped (no portal row, and not in
 *     data/joma-dropped-codes.json yet),
 *   - every portal code that is new since last week,
 *   - every lookup error,
 *   - every code the shop sells whose size run changed since last week (the
 *     search row replaces the crawl row, like tmp/joma-verify-crawls.mjs).
 *
 *   node --env-file=.env.local scripts/joma-weekly-verify.mjs <crawl.json> <baseline.json> <out.json> [--no-search]
 *
 * Writes <out.json>: the crawl plus
 *   products         + rows the search found that the crawl missed
 *   unknownCodes     codes whose search never answered: the sync leaves those
 *                    shop products exactly as they are (never "not on Joma")
 *   unverifiedNew    new portal codes the search could not confirm: their
 *                    stock is used, but they are not added as new products
 *   verify           counts and lists for the report
 * Resumable and cached via <out.json>.search-state.json. Exit 75 at JOMA_DEADLINE.
 */
import fs from "node:fs";
import path from "node:path";
import { JomaPortal, loginWithRetry, readJsonIf, searchCodes, writeJsonAtomic } from "./joma-portal-client.mjs";

const args = process.argv.slice(2);
const [crawlPath, baselinePath, outPath] = args.filter((a) => !a.startsWith("--"));
if (!outPath) throw new Error("Usage: joma-weekly-verify.mjs <crawl.json> <baseline.json> <out.json> [--no-search]");
const search = !args.includes("--no-search");
const root = path.resolve(import.meta.dirname, "..");
const statePath = `${outPath}.search-state.json`;
const CONCURRENCY = Number(process.env.JOMA_VERIFY_CONCURRENCY || 3);

const crawl = JSON.parse(fs.readFileSync(crawlPath, "utf8"));
const baseline = JSON.parse(fs.readFileSync(baselinePath, "utf8"));
const catalog = JSON.parse(fs.readFileSync(path.join(root, "data", "products.json"), "utf8"));
const droppedBefore = new Set(readJsonIf(path.join(root, "data", "joma-dropped-codes.json")) || []);

const baseOf = (c) => c.match(/^(.*)\.P\d+$/)?.[1] ?? (c.endsWith("V") ? c.slice(0, -1) : c);
const byCode = new Map(crawl.products.map((p) => [p.code, p]));
const hasRow = (code) => byCode.has(code) || byCode.has(baseOf(code));
const baselineCodes = new Set(baseline.products.map((p) => p.code));

const wouldDrop = catalog.filter((p) => !hasRow(p.code)).map((p) => p.code);
const lookupMissing = new Set(crawl.notOnPortal || []);
const active = new Set(catalog.filter((p) => p.available !== false || (p.stockQty ?? p.totalQty) > 0).map((p) => p.code));
const newlyDropping = wouldDrop.filter((c) => !droppedBefore.has(c) &&
  (active.has(c) || !lookupMissing.has(baseOf(c))));
const newOnPortal = crawl.products.filter((p) => !baselineCodes.has(p.code)).map((p) => p.code);
const lookupErrors = crawl.lookupErrors || [];
const baselineByCode = new Map(baseline.products.map((p) => [p.code, p]));
const shopCodes = new Set(catalog.flatMap((p) => [p.code, baseOf(p.code)]));
const sizeRun = (p) => (p.sizes || []).map((s) => s.size).join(" ");
const sizeRunChanged = crawl.products
  .filter((p) => shopCodes.has(p.code) && baselineByCode.has(p.code) && sizeRun(p) !== sizeRun(baselineByCode.get(p.code)))
  .map((p) => p.code);

const toSearch = [...new Set([...newlyDropping.map(baseOf), ...lookupErrors, ...newOnPortal, ...sizeRunChanged])];
let results = {};
if (search && toSearch.length) {
  const prior = readJsonIf(statePath);
  if (prior && prior.crawledAt !== crawl.crawledAt) fs.rmSync(statePath, { force: true });
  if (!readJsonIf(statePath)) writeJsonAtomic(statePath, { crawledAt: crawl.crawledAt, results: {} });
  const portal = new JomaPortal();
  await loginWithRetry(portal);
  results = await searchCodes(portal, toSearch, { statePath, concurrency: CONCURRENCY, label: "verify" });
} else {
  for (const c of toSearch) results[c] = "ERROR";
}

const unknown = new Set();
const foundBySearch = [];
for (const code of new Set([...newlyDropping.map(baseOf), ...lookupErrors])) {
  const r = results[code];
  if (r && typeof r === "object") {
    if (!byCode.has(code)) {
      byCode.set(code, { ...r, paths: ["(search only, not in any Joma folder)"], searchOnly: true });
      foundBySearch.push(code);
    }
  } else if (r !== "NOT_FOUND") {
    unknown.add(code);
  }
}
// Size run changed: a fresh search row wins over the crawl row; no answer keeps the crawl row.
const sizeRunConfirmed = [];
for (const code of sizeRunChanged) {
  const r = results[code];
  if (r && typeof r === "object" && byCode.has(code)) {
    byCode.set(code, { ...byCode.get(code), sizes: r.sizes, qty: r.qty });
    sizeRunConfirmed.push(code);
  }
}
const unverifiedNew = newOnPortal.filter((c) => typeof results[c] !== "object");

// Shop codes that really are newly gone: no row even after the search, and
// their search answered "not found".
const confirmedDropped = catalog
  .map((p) => p.code)
  .filter((c) => !droppedBefore.has(c) && active.has(c) && !hasRow(c) && results[baseOf(c)] === "NOT_FOUND");
const backOnPortal = [...droppedBefore].filter((c) => hasRow(c));

const verified = {
  ...crawl,
  products: [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code)),
  lookupErrors: [...unknown].filter((c) => lookupErrors.includes(c)).sort(),
  unknownCodes: [...unknown].sort(),
  unverifiedNew: unverifiedNew.sort(),
  verifiedAt: new Date().toISOString(),
  verify: {
    baselineCrawledAt: baseline.crawledAt,
    baselineProducts: baseline.products.length,
    baselineFolderProducts: baseline.products.filter((p) => !p.searchOnly).length,
    products: byCode.size,
    folderProducts: crawl.products.filter((p) => !p.searchOnly).length,
    searched: toSearch.length,
    searchRan: search,
    foundBySearch,
    unknownCodes: [...unknown].sort(),
    newOnPortal: newOnPortal.length,
    unverifiedNew: unverifiedNew.length,
    sizeRunChanged: sizeRunChanged.length,
    sizeRunConfirmed: sizeRunConfirmed.length,
    confirmedDropped: confirmedDropped.sort(),
    backOnPortal: backOnPortal.sort(),
  },
};
writeJsonAtomic(outPath, verified);
// The search state is kept (keyed by crawledAt) so a redo of the apply, e.g.
// after main moved, does not search the same codes again.
const v = verified.verify;
console.log(
  JSON.stringify({
    searched: v.searched,
    foundBySearch: foundBySearch.length,
    unknownCodes: v.unknownCodes.length,
    newOnPortal: v.newOnPortal,
    unverifiedNew: v.unverifiedNew,
    sizeRunChanged: v.sizeRunChanged,
    newlyDropped: v.confirmedDropped.length,
    backOnPortal: v.backOnPortal.length,
  }),
);
