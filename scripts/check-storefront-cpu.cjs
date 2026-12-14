// Run with tsx --require ./scripts/server-only-register.cjs scripts/check-storefront-cpu.cjs
const assert = require("node:assert/strict");
const test = require("node:test");

// No live database or Next server needed. Count actual snapshot loads.
let reads = 0;
require("next/cache").unstable_cache = (fn, keys) =>
  keys?.[0] === "storefront-overlay-v1"
    ? async () => {
        reads++;
        return { overlay: [], changed: [] };
      }
    : fn;

const { getCatalogLive, clearLiveCatalogMemo } = require("../lib/supabase/catalog");
const { GET: catalog } = require("../app/api/catalog/route");
const { GET: search } = require("../app/api/search/route");
const { generateStaticParams } = require("../app/product/[...code]/page");
const { CATEGORIES } = require("../lib/catalog");
const { LISTING_PAGE_SIZE } = require("../lib/listing-types");
const { getProductByCode } = require("../lib/offline-catalog");
const { isDeliberatelyHidden } = require("../lib/visibility");

test("empty searches skip the live catalog", async () => {
  const result = await search(new Request("https://example.org/api/search?q=%20"));
  assert.equal((await result.json()).listing.total, 0);
  assert.equal(reads, 0);
});

test("100 reads share one merge and invalidation refreshes it", async () => {
  const results = await Promise.all(Array.from({ length: 100 }, getCatalogLive));
  assert.equal(reads, 1);
  assert.ok(results.every((result) => result === results[0]));
  clearLiveCatalogMemo();
  assert.notEqual(await getCatalogLive(), results[0]);
  assert.equal(reads, 2);
});

test("catalog page size stays bounded", async () => {
  for (const [input, expected] of [["99999", 120], ["-2", LISTING_PAGE_SIZE], ["12", 12]]) {
    const response = await catalog(new Request("https://example.org/api/catalog?pageSize=" + input));
    const data = await response.json();
    assert.equal(data.pageSize, expected);
    assert.equal(data.products.length, expected);
  }
});

test("prebuilt products are unique, public and bounded by category count", () => {
  const codes = generateStaticParams().map(({ code }) => code.join("/"));
  assert.ok(codes.length > 0 && codes.length <= CATEGORIES.length * LISTING_PAGE_SIZE);
  assert.equal(new Set(codes).size, codes.length);
  for (const code of codes) {
    const product = getProductByCode(code);
    assert.ok(product && product.available !== false && !isDeliberatelyHidden(product));
  }
});
