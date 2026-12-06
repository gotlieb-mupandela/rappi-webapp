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
 * Stock shown as ">500" / "+500" counts as 500.
 *
 * Resumable: progress is saved to <out>.state.json every few collections. Run
 * the same command again after a crash, kill or timeout and it continues
 * (state older than JOMA_RESUME_HOURS, default 36, is ignored). Set
 * JOMA_DEADLINE (epoch ms) to stop cleanly at a time limit (exit 75).
 * Logins retry network drops; repeated call failures log in again.
 *
 * Exit codes: 0 ok, 2 crawl looks incomplete (too few products or more than
 * JOMA_MAX_FAILED_RATIO, default 5%, of collections failed), 4 login failed,
 * 5 two-factor asked, 75 deadline reached (rerun to continue).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  EXIT,
  JomaPortal,
  decode,
  loginWithRetry,
  makeRelogin,
  parseProducts,
  pastDeadline,
  readJsonIf,
  sleep,
  writeJsonAtomic,
} from "./joma-portal-client.mjs";

const out = process.argv[2] || path.join(os.tmpdir(), "joma-crawl.json");
const statePath = `${out}.state.json`;
const MIN_PRODUCTS = Number(process.env.JOMA_MIN_PRODUCTS || 3000);
const CONCURRENCY = Number(process.env.JOMA_CONCURRENCY || 3);
const MAX_FAILED_RATIO = Number(process.env.JOMA_MAX_FAILED_RATIO || 0.05);
const RESUME_MS = Number(process.env.JOMA_RESUME_HOURS || 36) * 3600e3;

function parseSubcategories(html) {
  return [...html.matchAll(/data-collection="(\d+)" data-link="(\d+)" data-title="([^"]*)"/g)].map(
    (m) => ({ collection: m[1], link: m[2], title: decode(m[3]) }),
  );
}

async function pool(items, worker, size = CONCURRENCY) {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (queue.length && !pastDeadline()) await worker(queue.shift());
    }),
  );
}

const portal = new JomaPortal();
const relogin = makeRelogin(portal);

// The portal throttles: never more than CONCURRENCY calls in flight, also
// while walking the folder tree (which fans out in parallel).
let active = 0;
const waiting = [];
async function limited(fn) {
  while (active >= CONCURRENCY) await new Promise((r) => waiting.push(r));
  active += 1;
  try {
    return await fn();
  } finally {
    active -= 1;
    waiting.shift()?.();
  }
}

async function json(...args) {
  for (let i = 1; ; i++) {
    try {
      const data = JSON.parse((await limited(() => portal.call(...args))).text);
      if (data.result !== 1) throw new Error(`${args[0]} ${args.slice(1, 4).join(",")}: ${data.msg}`);
      relogin.ok();
      return data;
    } catch (err) {
      await relogin.failed();
      if (i >= 3) throw err;
      await sleep(2000 * i);
    }
  }
}

let state = readJsonIf(statePath);
if (state && Date.now() - Date.parse(state.startedAt) > RESUME_MS) {
  console.error(`Ignoring old crawl state from ${state.startedAt}`);
  state = null;
}
if (state) {
  console.error(
    `Resuming crawl from ${state.startedAt}: ${state.done.length}/${state.collections?.length ?? "?"} collections, ${Object.keys(state.products).length} products`,
  );
} else {
  state = { startedAt: new Date().toISOString(), folders: null, collections: null, done: [], failed: [], products: {} };
}
const save = () => writeJsonAtomic(statePath, state);

await loginWithRetry(portal);

// 1. Folder tree -> collections. Quick; redone if a run died during it.
if (!state.collections) {
  const home = await portal.get("/catalog");
  const roots = [...new Set([...home.html.matchAll(/href="\/catalog#link=(\d+)"/g)].map((m) => m[1]))];
  const seenLinks = new Set();
  const collections = new Map(); // key collection:link -> path
  const folders = [];
  async function walk(link, trail) {
    if (seenLinks.has(link)) return;
    seenLinks.add(link);
    const data = await json("wsCatalogSubcategories", link);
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
  if (!roots.length || !collections.size) {
    console.error("Joma catalog menu came back empty");
    process.exit(EXIT.INCOMPLETE);
  }
  state.folders = folders.length;
  state.collections = [...collections];
  save();
}
console.error(`folders ${state.folders}, collections ${state.collections.length}`);

// 2. Every collection's products.
function addRows(rows, label) {
  for (const row of rows) {
    const prev = state.products[row.code];
    if (prev) {
      if (!prev.paths.includes(label)) prev.paths.push(label);
      if (row.qty > prev.qty) Object.assign(prev, { sizes: row.sizes, qty: row.qty });
    } else {
      state.products[row.code] = { ...row, paths: [label] };
    }
  }
}

async function crawlCollection([key, where]) {
  const [collection, link] = key.split(":");
  const data = await json("wsCatalogCollection", "Collection", collection, link, "", false, false, false, [], 0, 0);
  const label = where.startsWith("menu collection") ? decode(data.title) : where;
  addRows(parseProducts(data.html || ""), label);
}

const doneSet = new Set(state.done);
const failedKeys = new Set(state.failed.map((f) => f.key));
const todo = state.collections.filter(([key]) => !doneSet.has(key) && !failedKeys.has(key));
let sinceSave = 0;
await pool(todo, async (entry) => {
  try {
    await crawlCollection(entry);
    state.done.push(entry[0]);
  } catch (err) {
    state.failed.push({ key: entry[0], where: entry[1], error: String(err.message || err) });
  }
  if (++sinceSave >= 10) {
    sinceSave = 0;
    save();
  }
  const n = state.done.length + state.failed.length;
  if (n % 50 === 0) console.error(`collections ${n}/${state.collections.length}, products ${Object.keys(state.products).length}`);
});
save();

// 3. Failed collections get a few slower tries (the portal sometimes answers
// empty or times out under load).
if (!pastDeadline() && state.failed.length) {
  console.error(`retrying ${state.failed.length} failed collections`);
  const still = [];
  for (const f of state.failed) {
    let ok = false;
    for (let i = 0; i < 4 && !ok && !pastDeadline(); i++) {
      try {
        await crawlCollection([f.key, f.where]);
        ok = true;
      } catch (err) {
        f.error = String(err.message || err);
        await sleep(5000 * (i + 1));
      }
    }
    if (ok) state.done.push(f.key);
    else still.push(f);
  }
  state.failed = still;
  save();
}
if (pastDeadline()) {
  console.error("Deadline reached, crawl progress saved. Run again to continue.");
  process.exit(EXIT.DEADLINE);
}

const products = Object.values(state.products).sort((a, b) => a.code.localeCompare(b.code));
const result = {
  crawledAt: new Date().toISOString(),
  startedAt: state.startedAt,
  folders: state.folders,
  collections: state.collections.length,
  failedCollections: state.failed,
  products,
};
writeJsonAtomic(out, result);
fs.rmSync(statePath, { force: true });
console.log(
  JSON.stringify({
    out,
    products: products.length,
    inStock: products.filter((p) => p.qty > 0).length,
    collections: state.collections.length,
    failedCollections: state.failed.length,
  }),
);
if (products.length < MIN_PRODUCTS || state.failed.length > state.collections.length * MAX_FAILED_RATIO) {
  console.error(`Crawl looks incomplete (${products.length} products, ${state.failed.length} failed collections).`);
  process.exit(EXIT.INCOMPLETE);
}
