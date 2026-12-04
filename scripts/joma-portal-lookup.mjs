#!/usr/bin/env node
/**
 * Joma's folders do not list every product the portal sells. After a folder
 * crawl, look up each shop code the crawl did not find with the portal's
 * code search, and add what it returns to the crawl file.
 *
 *   node --env-file=.env.local scripts/joma-portal-lookup.mjs <crawl.json>
 *
 * Pack codes (X.P6, XV) are looked up by their base code. Codes the search
 * also cannot find are listed in crawl.notOnPortal.
 */
import fs from "node:fs";
import path from "node:path";
import { JomaPortal, parseProducts } from "./joma-portal-client.mjs";

const crawlPath = process.argv[2];
if (!crawlPath) throw new Error("Usage: joma-portal-lookup.mjs <crawl.json>");
const root = path.resolve(import.meta.dirname, "..");
const CONCURRENCY = Number(process.env.JOMA_CONCURRENCY || 8);

const crawl = JSON.parse(fs.readFileSync(crawlPath, "utf8"));
const catalog = JSON.parse(fs.readFileSync(path.join(root, "data", "products.json"), "utf8"));
const byCode = new Map(crawl.products.map((p) => [p.code, p]));
const baseOf = (c) => c.match(/^(.*)\.P\d+$/)?.[1] ?? (c.endsWith("V") ? c.slice(0, -1) : c);

const missing = [...new Set(catalog.map((p) => baseOf(p.code)).filter((c) => !byCode.has(c)))];
console.error(`looking up ${missing.length} shop codes the folder crawl did not find`);

const portal = new JomaPortal();
const login = JSON.parse((await portal.login()).text);
if (login.result !== 1) throw new Error(`Joma login refused: ${JSON.stringify(login.msg)}`);
await portal.get("/catalog");

const notFound = [];
const errors = [];
let found = 0;
let done = 0;
const queue = [...missing];
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    while (queue.length) {
      const code = queue.shift();
      let rows = null;
      for (let i = 0; i < 5 && rows === null; i++) {
        try {
          const data = JSON.parse((await portal.call("wsQrSearch", code, 0)).text);
          if (data.result === 1) rows = parseProducts(data.html || "");
          else throw new Error(`result ${data.result}`);
        } catch {
          await new Promise((r) => setTimeout(r, 3000 * (i + 1)));
        }
      }
      // A search that never answered is not proof the product is gone.
      const hit = rows?.find((r) => r.code === code);
      if (hit) {
        byCode.set(code, { ...hit, paths: ["(search only, not in any Joma folder)"], searchOnly: true });
        found += 1;
      } else if (rows === null) {
        errors.push(code);
      } else {
        notFound.push(code);
      }
      if (++done % 200 === 0) console.error(`looked up ${done}/${missing.length}, found ${found}, errors ${errors.length}`);
    }
  }),
);

crawl.products = [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code));
crawl.notOnPortal = notFound.sort();
crawl.lookupErrors = errors.sort();
crawl.lookedUpAt = new Date().toISOString();
fs.writeFileSync(crawlPath, JSON.stringify(crawl));
console.log(JSON.stringify({ lookedUp: missing.length, foundBySearch: found, notOnPortal: notFound.length, errors: errors.length }));
if (errors.length) process.exitCode = 3;
