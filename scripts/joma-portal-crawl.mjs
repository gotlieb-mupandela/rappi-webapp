#!/usr/bin/env node
/**
 * Crawl the whole Joma B2B portal: every folder, every product, per-size
 * "Stock disponible", prices and photo.
 *
 *   node --env-file=.env.local scripts/joma-portal-crawl.mjs [out.json]
 *
 * Needs JOMA_USER and JOMA_PASSWORD. Writes (default /tmp/joma-crawl.json):
 *   { crawledAt, folders, products: [{ code, title, paths[], image,
 *     listUsd, offerUsd, sizes: [{ size, stock }], qty }] }
 * Stock shown as ">500" / "+500" counts as 500. Exits non-zero if the crawl
 * looks broken (login fails or far too few products), so a bad crawl never
 * wipes the shop's stock.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { JomaPortal, decode, parseProducts } from "./joma-portal-client.mjs";

const out = process.argv[2] || path.join(os.tmpdir(), "joma-crawl.json");
const MIN_PRODUCTS = Number(process.env.JOMA_MIN_PRODUCTS || 3000);
const CONCURRENCY = Number(process.env.JOMA_CONCURRENCY || 6);

function parseSubcategories(html) {
  return [...html.matchAll(/data-collection="(\d+)" data-link="(\d+)" data-title="([^"]*)"/g)].map(
    (m) => ({ collection: m[1], link: m[2], title: decode(m[3]) }),
  );
}

async function pool(items, worker) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (queue.length) await worker(queue.shift());
    }),
  );
}

async function retry(fn, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      if (i >= tries) throw err;
      await new Promise((r) => setTimeout(r, 2000 * i));
    }
  }
}

async function json(portal, ...args) {
  const r = await retry(() => portal.call(...args));
  const data = JSON.parse(r.text);
  if (data.result !== 1) throw new Error(`${args[0]} ${args.slice(1, 4).join(",")}: ${data.msg}`);
  return data;
}

const portal = new JomaPortal();
const login = JSON.parse((await portal.login()).text);
if (login.result !== 1) throw new Error(`Joma login refused: ${JSON.stringify(login.msg)}`);
if (login.tfa == 1) throw new Error("Joma asked for a two-factor code. Log in once by hand, then retry.");
const home = await portal.get("/catalog");

// Top-level menu links (Man, Woman, Kids, Footwear, ...), then walk down.
const roots = [
  ...new Set([...home.html.matchAll(/href="\/catalog#link=(\d+)"/g)].map((m) => m[1])),
];
const seenLinks = new Set();
const collections = new Map(); // key collection:link -> path
const folders = [];

async function walk(link, trail) {
  if (seenLinks.has(link)) return;
  seenLinks.add(link);
  const data = await json(portal, "wsCatalogSubcategories", link);
  const here = [...trail, decode(data.title)];
  const kids = parseSubcategories(data.html || "");
  folders.push({ link, path: here.join(" > "), children: kids.length });
  await Promise.all(
    kids.map(async (k) => {
      if (k.collection !== "0") {
        const key = `${k.collection}:${k.link}`;
        if (!collections.has(key)) collections.set(key, [...here, k.title].join(" > "));
      } else {
        await walk(k.link, here);
      }
    }),
  );
}
await Promise.all(roots.map((link) => walk(link, [])));
// Collections linked straight from the menu (collection=X&link=Y).
for (const m of home.html.matchAll(/href="\/catalog#collection=(\d+)&(?:amp;)?link=(\d+)"/g)) {
  const key = `${m[1]}:${m[2]}`;
  if (!collections.has(key)) collections.set(key, `menu collection ${m[1]}`);
}
console.error(`folders ${folders.length}, collections ${collections.size}`);

const byCode = new Map();
let done = 0;
const failed = [];
await pool([...collections], async ([key, where]) => {
  const [collection, link] = key.split(":");
  try {
    const data = await json(
      portal, "wsCatalogCollection", "Collection", collection, link, "", false, false, false, [], 0, 0,
    );
    const label = where.startsWith("menu collection") ? decode(data.title) : where;
    for (const row of parseProducts(data.html || "")) {
      const prev = byCode.get(row.code);
      if (prev) {
        if (!prev.paths.includes(label)) prev.paths.push(label);
        if (row.qty > prev.qty) Object.assign(prev, { sizes: row.sizes, qty: row.qty });
      } else {
        byCode.set(row.code, { ...row, paths: [label] });
      }
    }
  } catch (err) {
    failed.push({ key, where, error: String(err.message || err) });
  }
  if (++done % 50 === 0) console.error(`collections ${done}/${collections.size}, products ${byCode.size}`);
});

// One more go at collections that failed (the portal sometimes answers empty).
const retryList = failed.splice(0);
await pool(retryList, async ({ key, where }) => {
  const [collection, link] = key.split(":");
  try {
    const data = await json(portal, "wsCatalogCollection", "Collection", collection, link, "", false, false, false, [], 0, 0);
    for (const row of parseProducts(data.html || "")) {
      const prev = byCode.get(row.code);
      if (prev) { if (!prev.paths.includes(where)) prev.paths.push(where); }
      else byCode.set(row.code, { ...row, paths: [where] });
    }
  } catch (err) {
    failed.push({ key, where, error: String(err.message || err) });
  }
});

const products = [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code));
const result = {
  crawledAt: new Date().toISOString(),
  folders: folders.length,
  collections: collections.size,
  failedCollections: failed,
  products,
};
fs.writeFileSync(out, JSON.stringify(result));
console.log(
  JSON.stringify({
    out,
    products: products.length,
    inStock: products.filter((p) => p.qty > 0).length,
    collections: collections.size,
    failedCollections: failed.length,
  }),
);
if (products.length < MIN_PRODUCTS || failed.length > collections.size * 0.05) {
  console.error(`Crawl looks incomplete (${products.length} products, ${failed.length} failed collections).`);
  process.exit(2);
}
