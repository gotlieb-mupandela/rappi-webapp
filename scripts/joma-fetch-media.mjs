#!/usr/bin/env node
// Joma media fetcher: official Joma copy + photo gallery for a list of product codes.
// Reusable by the weekly run. Read-only against Joma public web (no login, no DB writes).
//
//   node scripts/joma-fetch-media.mjs --codes <file> --out <dir> [--crawl <crawl.json>] [--concurrency 3]
//
// --codes : JSON array of codes or of { code, inStock? } objects (e.g. new-products/new-codes.json),
//           or a text file with one code per line. inStock:true codes are processed first.
// --crawl : optional crawl JSON ({ products:[{code,image,qty}] }) for the B2B photo fallback and in-stock order.
// --out   : writes descriptions.json {code: text}, images.json {code:{imageUrl,images[]}},
//           missing.json {noDescription[], noImages[], notOnJomaSite[]}, cache.json (raw, resumable).
//           Partial results are flushed every 200 codes; re-running resumes from cache.json.
//
// Source order: joma-sport.com Product-Variation JSON (en_IE: longDescription + pdp_large),
// base code (X.P6 -> X, XV -> X) when the code itself is unknown, Demandware static _1.._8 probe,
// then the crawl's v1.joma-sport.net photo (full-size, _large stripped). Never invents copy.
import dns from "node:dns";
import fs from "node:fs";
import path from "node:path";
dns.setDefaultResultOrder("ipv4first");


export const DW_BASE = "https://www.joma-sport.com/on/demandware.static/-/Sites-joma-masterCatalog/default/images/medium";
const UA = "Mozilla/5.0 (compatible; RappiCatalog/1.0)";
const CONCURRENCY = 3;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function decode(t) {
  return t.replace(/&nbsp;/gi, " ").replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&[a-z]+;/gi, " ");
}
export function htmlToText(html) {
  if (!html) return "";
  const raw = String(html).replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|li|h\d)>/gi, "\n\n").replace(/<li[^>]*>/gi, "- ").replace(/<[^>]+>/g, " ");
  return decode(raw).replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n[ \t]+/g, "\n").replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}
export function baseCode(code) {
  if (/\.P\d+$/i.test(code)) return code.replace(/\.P\d+$/i, "");
  if (/[A-Z0-9]V$/.test(code) && code.length > 4) return code.slice(0, -1);
  return null;
}

async function fetchRetry(url, opts = {}, tries = 5) {
  for (let a = 1; a <= tries; a++) {
    const ac = new AbortController();
    const t = setTimeout(() => ac.abort(), 30000);
    try {
      const r = await fetch(url, { ...opts, signal: ac.signal, headers: { "user-agent": UA, ...(opts.headers || {}) } });
      const body = opts.method === "HEAD" ? "" : await r.text();
      if (r.status === 429 || r.status === 502 || r.status === 503 || r.status === 504) throw new Error(`http ${r.status}`);
      return { status: r.status, body };
    } catch (e) {
      if (a === tries) return { status: 0, body: "", error: String(e.message || e) };
      await sleep(1000 * 2 ** (a - 1));
    } finally { clearTimeout(t); }
  }
}

export async function variation(pid) {
  const url = `https://www.joma-sport.com/on/demandware.store/Sites-joma_eu-Site/en_IE/Product-Variation?pid=${encodeURIComponent(pid)}&quantity=1`;
  const r = await fetchRetry(url, { headers: { "x-requested-with": "XMLHttpRequest", accept: "application/json" } });
  if (r.status === 0) return { state: "error", error: r.error };
  let j; try { j = JSON.parse(r.body); } catch { return { state: r.status === 200 ? "error" : "notfound", error: `non-json ${r.status}` }; }
  const p = j.product;
  if (!p || !p.id) return { state: "notfound" };
  const files = [];
  for (const im of p.images?.pdp_large || []) {
    const m = String(im.url || "").match(/\/images\/medium\/([^/?#]+\.(?:jpe?g|png|webp))/i);
    if (m && !/no-?image|placeholder/i.test(m[1]) && !files.includes(m[1])) files.push(m[1]);
  }
  return {
    state: "ok", id: p.id, name: p.productName || "", online: p.online,
    description: htmlToText(p.longDescription) || "",
    shortDescription: htmlToText(p.shortDescription) || "",
    images: files.map((f) => `${DW_BASE}/${f}`),
  };
}

export async function probeImage(url) {
  // ranged GET: Demandware HEAD is flaky; v1 HEAD is fine but ranged GET works for both.
  const r = await fetchRetry(url, { headers: { range: "bytes=0-0", accept: "image/*" } }, 4);
  if (r.status === 200 || r.status === 206) return "ok";
  if (r.status === 0) return "unknown";
  return `http ${r.status}`;
}

export async function probeDw(code) {
  const urls = [];
  for (let n = 1; n <= 8; n++) {
    const u = `${DW_BASE}/${code}_${n}.jpg`;
    if ((await probeImage(u)) !== "ok") break;
    urls.push(u);
  }
  return urls;
}

export const upgradeV1 = (u) => String(u || "").replace(/_large(?=\.(jpe?g|png|webp)(\?|$))/i, "");

export async function lookup(code, crawlImage) {
  const rec = { code, at: new Date().toISOString() };
  let v = await variation(code);
  rec.via = code;
  const base = baseCode(code);
  if (v.state !== "ok" && base) { const vb = await variation(base); if (vb.state === "ok") { v = vb; rec.via = base; } }
  rec.state = v.state;
  if (v.error) rec.error = v.error;
  if (v.state === "ok") {
    Object.assign(rec, { name: v.name, online: v.online, description: v.description, shortDescription: v.shortDescription, images: v.images, imageSource: v.images.length ? "joma-pdp" : null });
  }
  if (!rec.images?.length) {
    const dw = await probeDw(rec.via === code && base ? base : code);
    if (dw.length) { rec.images = dw; rec.imageSource = "demandware-probe"; }
  }
  // The B2B portal uses default.jpg and default_large.jpg when a product has no photo.
  if (!rec.images?.length && crawlImage && !/\/default(?:_large)?\.(?:jpe?g|png|webp)(?:[?#]|$)/i.test(crawlImage)) {
    const full = upgradeV1(crawlImage);
    if ((await probeImage(full)) === "ok") { rec.images = [full]; rec.imageSource = "joma-b2b-crawl"; }
    else if ((await probeImage(crawlImage)) === "ok") { rec.images = [crawlImage]; rec.imageSource = "joma-b2b-crawl-large"; }
  }
  if (!rec.images) rec.images = [];
  return rec;
}

export async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const idx = i++; await fn(items[idx], idx); }
  }));
}


const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
function loadCodes(file) {
  const raw = fs.readFileSync(file, 'utf8').replace(/^﻿/, '');
  let list;
  try { list = JSON.parse(raw); } catch { list = raw.split(/\r?\n/).map((s) => s.trim()).filter(Boolean); }
  if (!Array.isArray(list)) list = list.codes || Object.keys(list);
  return list.map((x) => (typeof x === 'string' ? { code: x } : x)).filter((x) => x && x.code);
}
async function cli() {
  const codesFile = opt('--codes'), outDir = opt('--out');
  if (!codesFile || !outDir) { console.error('usage: joma-fetch-media.mjs --codes <file> --out <dir> [--crawl <file>] [--concurrency N]'); process.exit(2); }
  const conc = Math.max(1, Math.min(4, Number(opt('--concurrency', 3)) || 3));
  fs.mkdirSync(outDir, { recursive: true });
  const crawlFile = opt('--crawl');
  const crawl = new Map(crawlFile ? JSON.parse(fs.readFileSync(crawlFile, 'utf8')).products.map((p) => [p.code, p]) : []);
  const seen = new Set();
  const items = loadCodes(codesFile).filter((x) => !seen.has(x.code) && seen.add(x.code)).map((x) => {
    const c = crawl.get(x.code);
    return { code: x.code, inStock: x.inStock ?? (c ? c.qty > 0 : false), qty: c?.qty ?? 0, image: x.image ?? c?.image ?? null };
  });
  items.sort((a, b) => (b.inStock - a.inStock) || b.qty - a.qty || a.code.localeCompare(b.code));
  const cacheFile = path.join(outDir, 'cache.json');
  const cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, 'utf8')) : {};
  const todo = items.filter((x) => !cache[x.code] || cache[x.code].state === 'error');
  console.log(JSON.stringify({ codes: items.length, inStock: items.filter((x) => x.inStock).length, cached: items.length - todo.length, todo: todo.length }));
  const flush = () => {
    fs.writeFileSync(cacheFile + '.tmp', JSON.stringify(cache)); fs.renameSync(cacheFile + '.tmp', cacheFile);
    writeMediaOutputs(items.map((x) => x.code), cache, outDir);
  };
  let done = 0;
  await pool(todo, conc, async (x) => {
    cache[x.code] = await lookup(x.code, x.image);
    if (++done % 200 === 0) { flush(); console.log(new Date().toISOString() + ' ' + done + '/' + todo.length); }
  });
  flush();
  const s = writeMediaOutputs(items.map((x) => x.code), cache, outDir);
  console.log(JSON.stringify({ done, ...s }));
}
export function writeMediaOutputs(codes, cache, outDir) {
  const desc = {}, imgs = {}, missing = { noDescription: [], noImages: [], notOnJomaSite: [], errors: [] };
  for (const code of codes) {
    const r = cache[code];
    if (!r) continue;
    if (r.state === 'error') missing.errors.push(code);
    if (r.state === 'notfound') missing.notOnJomaSite.push(code);
    if (r.description) desc[code] = r.description; else missing.noDescription.push(code);
    if (r.images?.length) imgs[code] = { imageUrl: r.images[0], images: r.images }; else missing.noImages.push(code);
  }
  fs.writeFileSync(path.join(outDir, 'descriptions.json'), JSON.stringify(desc, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'images.json'), JSON.stringify(imgs, null, 2) + '\n');
  fs.writeFileSync(path.join(outDir, 'missing.json'), JSON.stringify(missing, null, 2) + '\n');
  return { descriptions: Object.keys(desc).length, images: Object.keys(imgs).length, noDescription: missing.noDescription.length, noImages: missing.noImages.length, notOnJomaSite: missing.notOnJomaSite.length, errors: missing.errors.length };
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) await cli();
