#!/usr/bin/env node
/**
 * Joma's folders do not list every product the portal sells. After a folder
 * crawl, look up each shop code the crawl did not find with the portal's
 * code search, and add what it returns to the crawl file.
 *
 *   node --env-file=.env.local scripts/joma-portal-lookup.mjs <crawl.json>
 *
 * Pack codes (X.P6, XV) are looked up by their base code. Codes the search
 * also cannot find are listed in crawl.notOnPortal; searches that never
 * answered go to crawl.lookupErrors (never proof a product is gone).
 *
 * Resumable: answers are saved to <crawl>.lookup-state.json as it goes, so a
 * rerun after a crash or JOMA_DEADLINE (exit 75) only searches what is left.
 * Exit codes: 0 ok, 3 some searches never answered, 4 login failed,
 * 5 two-factor asked, 75 deadline reached.
 */
import fs from "node:fs";
import path from "node:path";
import { JomaPortal, loginWithRetry, readJsonIf, searchCodes, writeJsonAtomic } from "./joma-portal-client.mjs";

const crawlPath = process.argv[2];
if (!crawlPath) throw new Error("Usage: joma-portal-lookup.mjs <crawl.json>");
const root = path.resolve(import.meta.dirname, "..");
const CONCURRENCY = Number(process.env.JOMA_CONCURRENCY || 3);
const statePath = `${crawlPath}.lookup-state.json`;

const crawl = JSON.parse(fs.readFileSync(crawlPath, "utf8"));
const catalog = JSON.parse(fs.readFileSync(path.join(root, "data", "products.json"), "utf8"));
const byCode = new Map(crawl.products.map((p) => [p.code, p]));
const baseOf = (c) => c.match(/^(.*)\.P\d+$/)?.[1] ?? (c.endsWith("V") ? c.slice(0, -1) : c);

// A state file from another crawl is ignored.
const prior = readJsonIf(statePath);
if (prior && prior.crawledAt !== crawl.crawledAt) fs.rmSync(statePath, { force: true });

// Codes found by an earlier lookup run are already in crawl.products, so only
// count the folder rows when deciding what to search.
const folderCodes = new Set(crawl.products.filter((p) => !p.searchOnly).map((p) => p.code));
const missing = [...new Set(catalog.map((p) => baseOf(p.code)).filter((c) => !folderCodes.has(c)))];
console.error(`looking up ${missing.length} shop codes the folder crawl did not find`);

const portal = new JomaPortal();
await loginWithRetry(portal);
if (!readJsonIf(statePath)) writeJsonAtomic(statePath, { crawledAt: crawl.crawledAt, results: {} });
const results = await searchCodes(portal, missing, { statePath, concurrency: CONCURRENCY, label: "lookup" });

const notFound = [];
const errors = [];
let found = 0;
for (const code of missing) {
  const r = results[code];
  if (r && typeof r === "object") {
    byCode.set(code, { ...r, paths: ["(search only, not in any Joma folder)"], searchOnly: true });
    found += 1;
  } else if (r === "NOT_FOUND") {
    notFound.push(code);
  } else {
    errors.push(code);
  }
}

crawl.products = [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code));
crawl.notOnPortal = notFound.sort();
crawl.lookupErrors = errors.sort();
crawl.lookedUpAt = new Date().toISOString();
writeJsonAtomic(crawlPath, crawl);
fs.rmSync(statePath, { force: true });
console.log(JSON.stringify({ lookedUp: missing.length, foundBySearch: found, notOnPortal: notFound.length, errors: errors.length }));
if (errors.length) process.exitCode = 3;
