import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const catalog = JSON.parse(readFileSync(new URL("../data/products.json", import.meta.url), "utf8"));
assert(Array.isArray(catalog) && catalog.length > 0, "Empty catalog");
const codes = new Set();
for (const row of catalog) {
  const { code, sizes, images } = row;
  assert(typeof code === "string" && code && !codes.has(code), `Invalid or duplicate code: ${code}`);
  codes.add(code);
  for (const field of ["id", "name", "category", "subcategory"]) {
    assert(typeof row[field] === "string" && row[field], `${code}: missing ${field}`);
  }
  assert.equal(row.currency, "NAD", code);
  assert(Number.isFinite(row.unitPrice) && row.unitPrice >= 0 && (!row.available || row.unitPrice > 0), `${code}: invalid price`);
  assert(Number.isInteger(row.stockQty) && row.stockQty >= 0, `${code}: invalid stock`);
  assert(Array.isArray(sizes) && sizes.length && sizes.every(s => s.size && Number.isInteger(s.stock) && s.stock >= 0), `${code}: invalid sizes`);
  assert(Array.isArray(images) && (images[0] ?? "") === row.imageUrl, `${code}: invalid primary image`);
  if (row.available && !images.length) console.warn(`${code}: missing supplier photos`);
}
console.log(`Checked ${codes.size} unique catalog products`);
