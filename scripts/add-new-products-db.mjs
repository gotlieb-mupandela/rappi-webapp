#!/usr/bin/env node
/**
 * Insert catalog products that Supabase does not have yet (new Joma products).
 * Existing database rows are never touched, so admin price edits and deals stay.
 *
 *   node --env-file=.env.local scripts/add-new-products-db.mjs [--dry-run]
 *
 * Reads data/products.json. Uses the same upsert RPCs as
 * scripts/backfill-supabase-from-bake.mjs, but only for codes missing in the DB.
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

const root = path.resolve(import.meta.dirname, "..");
const dryRun = process.argv.includes("--dry-run");
const SELL_AS = new Set(["pack", "assortment", "multipack"]);

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

async function rpc(name, args) {
  const { data, error } = await admin.rpc(name, args);
  if (error) throw new Error(`${name}: ${error.message}`);
  return data;
}

const catalog = JSON.parse(fs.readFileSync(path.join(root, "data", "products.json"), "utf8"));
const dbCodes = new Set();
for (let from = 0; ; from += 1000) {
  const { data, error } = await admin.from("products").select("code").range(from, from + 999);
  if (error) throw new Error(error.message);
  for (const row of data ?? []) dbCodes.add(row.code);
  if (!data || data.length < 1000) break;
}
const { data: categories, error: catError } = await admin.from("categories").select("slug");
if (catError) throw new Error(catError.message);
const slugs = new Set((categories ?? []).map((c) => c.slug));

const fresh = catalog.filter((p) => !dbCodes.has(p.code));
const rows = fresh.map((row) => ({
  id: row.id,
  code: row.code,
  item: row.item ?? "",
  title: row.title ?? "",
  name: row.name ?? "",
  display_name: row.displayName ?? row.name ?? "",
  category_slug: slugs.has(row.category) ? row.category : "sportswear",
  subcategory: row.subcategory || "general",
  gender: row.gender || "unisex",
  price: Number(row.price) || 0,
  unit_price: Number(row.unitPrice) || 0,
  currency: row.currency || "NAD",
  sheet_category: row.sheetCategory ?? null,
  badge: row.badge ?? null,
  image_url: row.imageUrl || "",
  images: Array.isArray(row.images) ? row.images : row.imageUrl ? [row.imageUrl] : [],
  description: row.description || "",
  hubs: Array.isArray(row.hubs) ? row.hubs : [],
  available: row.available !== false,
  sell_as: SELL_AS.has(row.sellAs) ? row.sellAs : null,
  pack_size: Number.isFinite(Number(row.packSize)) ? Number(row.packSize) : null,
}));
const sizes = fresh.flatMap((row) =>
  (row.sizes || [])
    .filter((s) => String(s.size || "").trim())
    .map((s) => ({ product_id: row.id, size: String(s.size).trim(), stock: Math.max(0, Number(s.stock) || 0) })),
);

console.log(JSON.stringify({ catalog: catalog.length, inDb: dbCodes.size, toInsert: rows.length, sizes: sizes.length, dryRun }));
if (dryRun || !rows.length) process.exit(0);
for (let i = 0; i < rows.length; i += 200) await rpc("_sync_upsert_products", { rows: rows.slice(i, i + 200) });
for (let i = 0; i < sizes.length; i += 800) await rpc("_sync_upsert_sizes", { rows: sizes.slice(i, i + 800) });
console.log(`Inserted ${rows.length} products: ${rows.map((r) => r.code).join(", ")}`);
