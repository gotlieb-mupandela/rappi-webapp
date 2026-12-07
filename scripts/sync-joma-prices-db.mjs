#!/usr/bin/env node
import fs from "node:fs";
import { loadRepoProducts, createStockSyncClient, revalidateStorefrontCatalog } from "./sync-stock-db.mjs";

const [reportPath] = process.argv.slice(2);
if (!reportPath) throw new Error("Usage: sync-joma-prices-db.mjs <weekly-price-report> [--dry-run]");
const dryRun = process.argv.includes("--dry-run");
const { changes } = JSON.parse(fs.readFileSync(reportPath, "utf8"));
const catalog = new Map(loadRepoProducts().map((row) => [row.code, row]));
const byCode = new Map(changes.map((change) => [change.code, change]));
if (byCode.size !== changes.length) throw new Error("The Joma price report has duplicate codes");
for (const { code, oldPrice, oldUnitPrice, newPrice } of changes) {
  const row = catalog.get(code);
  if (!row || row.price !== newPrice || row.unitPrice !== newPrice ||
      ![oldPrice, oldUnitPrice, newPrice].every(Number.isFinite) || oldPrice <= 0 || newPrice <= 0) {
    throw new Error(`Invalid baked Joma price change for ${code}`);
  }
}

function matches(row, price, unitPrice) {
  return row.price != null && row.unit_price != null &&
    Number(row.price) === price && Number(row.unit_price) === unitPrice;
}

const pending = [];
if (changes.length) {
  const db = createStockSyncClient();
  for (let start = 0; start < changes.length; start += 100) {
    const batch = changes.slice(start, start + 100);
    const { data, error } = await db.from("products").select("code,price,unit_price")
      .in("code", batch.map(({ code }) => code));
    if (error) throw new Error(`Could not read Joma prices: ${error.message}`);
    const prices = new Map(data.map((row) => [row.code, row]));
    for (const change of batch) {
      const row = prices.get(change.code);
      if (!row) throw new Error(`Missing database row for Joma price change: ${change.code}`);
      if (matches(row, change.newPrice, change.newPrice)) continue;
      if (!matches(row, change.oldPrice, change.oldUnitPrice)) {
        throw new Error(`Database price differs from both the old and new catalog price for ${change.code}`);
      }
      pending.push(change);
    }
  }
  if (!dryRun) {
    for (const { code, oldPrice, oldUnitPrice, newPrice } of pending) {
      const { data, error } = await db.from("products")
        .update({ price: newPrice, unit_price: newPrice })
        .eq("code", code).eq("price", oldPrice).eq("unit_price", oldUnitPrice)
        .select("code").maybeSingle();
      if (error || !data) throw new Error(`Could not update Joma price for ${code}: ${error?.message ?? "price moved during sync"}`);
    }
    await revalidateStorefrontCatalog();
  }
}
console.log(JSON.stringify({ dryRun, priceChanges: changes.length, pending: pending.length, updated: dryRun ? 0 : pending.length }));
