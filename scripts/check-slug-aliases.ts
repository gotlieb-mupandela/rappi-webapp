/**
 * Old public slugs (joma-flow, joma-kids) and the new ones (flow, kids)
 * must select the same products. The live Flow folder is empty, so the
 * product-set check uses a fixture. Responses keep the new slug and label.
 *
 * Run: npx tsx scripts/check-slug-aliases.ts
 */
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import nextConfig from "../next.config";
import { config as middlewareConfig, middleware } from "../middleware";
import { buildListing, filterListing, listingHref, parseListingQuery } from "../lib/listing-core";
import { jomaFolderByKey } from "../lib/joma-tree";
import type { ListingItem } from "../lib/listing-types";
import { canonicalSlug, canonicalSlugLabel, SLUG_ALIASES } from "../lib/slug-aliases";
import { fixedSlugRedirect, slugRedirectEntries, slugRedirectTargets } from "../lib/slug-redirects";

function item(code: string, subcategory: string, folders: string[]): ListingItem {
  return {
    id: code,
    code,
    item: code,
    title: code,
    name: code,
    displayName: code,
    category: "shoes",
    subcategory,
    gender: "unisex",
    price: 10,
    unitPrice: 10,
    currency: "NAD",
    sheetCategory: null,
    totalQty: 1,
    stockQty: 1,
    badge: null,
    sizeOptions: ["42"],
    sizes: [{ size: "42", stock: 1 }],
    imageUrl: "/brand/placeholder.webp",
    images: ["/brand/placeholder.webp"],
    available: true,
    hasImage: true,
    folders,
  };
}

const catalog = [
  item("FLOW-NEW", "flow", ["flow"]),
  item("FLOW-OLD", "joma-flow", ["joma-flow"]),
  item("OTHER", "running-shoes", ["running-shoes"]),
];

function codes(query: { sub?: string; group?: string }) {
  return filterListing(catalog, query)
    .map((product) => product.code)
    .sort();
}

const same = ["FLOW-NEW", "FLOW-OLD"];
assert.deepEqual(codes({ sub: "flow" }), same);
assert.deepEqual(codes({ sub: "joma-flow" }), same);
assert.deepEqual(codes({ group: "flow" }), same);
assert.deepEqual(codes({ group: "joma-flow" }), same);

for (const query of [{ sub: "joma-flow" }, { sub: "flow" }, { group: "joma-flow" }, { group: "flow" }]) {
  const listing = buildListing(catalog, query);
  assert.deepEqual(
    listing.products.map((product) => product.code).sort(),
    same,
  );
  assert.ok(listing.products.every((product) => product.subcategory === "flow"));
  const facet = listing.facets.subs.find((sub) => sub.slug === "flow");
  assert.equal(facet?.name, "Flow");
  assert.equal(facet?.count, 2);
  assert.equal(
    listing.facets.subs.some((sub) => sub.slug === "joma-flow" || sub.slug === "joma-kids"),
    false,
  );
}

assert.equal(canonicalSlug("joma-kids"), "kids");
assert.equal(canonicalSlug("kids"), "kids");
assert.equal(canonicalSlugLabel("joma-kids"), "KIDS");
assert.equal(canonicalSlugLabel("joma-flow"), "Flow");
assert.equal(parseListingQuery({ sub: "joma-flow", group: "joma-flow" }).group, "flow");
assert.equal(parseListingQuery({ sub: "joma-flow" }).sub, "flow");
assert.equal(
  listingHref("/shop/shoes", { sub: "joma-flow", group: "joma-flow" }),
  "/shop/shoes?sub=flow&group=flow",
);

const flow = jomaFolderByKey("joma-flow");
assert.equal(flow?.key, "flow");
assert.equal(flow?.label, "Flow");
assert.equal(jomaFolderByKey("flow"), flow);

assert.deepEqual(Object.keys(SLUG_ALIASES).sort(), ["joma-flow", "joma-kids"]);
assert.deepEqual(Object.values(SLUG_ALIASES).sort(), ["flow", "kids"]);

assert.equal(
  fixedSlugRedirect("/shop/shoes", new URLSearchParams("group=joma-flow")),
  "/shop/shoes?group=flow",
);
assert.equal(
  fixedSlugRedirect("/shop/shoes", new URLSearchParams("sub=joma-flow")),
  "/shop/shoes?sub=flow",
);
assert.equal(
  fixedSlugRedirect("/shop/kids", new URLSearchParams("tab=joma-kids&group=k14-sweatshirts-jackets")),
  "/shop/kids?group=k14-sweatshirts-jackets&tab=kids",
);
assert.equal(fixedSlugRedirect("/shop/joma-flow", new URLSearchParams()), "/shop/shoes?group=flow");
assert.equal(fixedSlugRedirect("/category/joma-flow", new URLSearchParams()), "/shop/shoes?group=flow");

assert.equal(
  fixedSlugRedirect("/shop/shoes", new URLSearchParams("group=joma-flow&next=https://evil.example")),
  undefined,
);
assert.equal(
  fixedSlugRedirect("/shop/kids", new URLSearchParams("group=k14-sweatshirts-jackets&tab=joma-kids&page=2")),
  undefined,
);
assert.equal(fixedSlugRedirect("/shop/shoes", new URLSearchParams("group=running-shoes")), undefined);
assert.equal(fixedSlugRedirect("/api/catalog", new URLSearchParams("sub=joma-flow")), undefined);
assert.equal(fixedSlugRedirect("/shop/not-a-page", new URLSearchParams("tab=joma-kids")), undefined);

for (const target of slugRedirectTargets()) {
  assert.match(target, /^\//);
  assert.equal(target.startsWith("//"), false);
  assert.equal(target.includes("://"), false);
  assert.equal(target.includes(":"), false);
  assert.equal(target.includes(".."), false);
  assert.equal(target.includes("joma-flow"), false);
  assert.equal(target.includes("joma-kids"), false);
}

function expectedParts(target: string) {
  const splitAt = target.indexOf("?");
  return {
    pathname: splitAt === -1 ? target : target.slice(0, splitAt),
    search: splitAt === -1 ? "" : target.slice(splitAt),
  };
}

async function assertMiddlewareTarget(from: string, target: string, hostHeader: string) {
  const requestUrl = new URL(from, "https://shop.example");
  const response = await middleware(
    new NextRequest(requestUrl, { headers: { host: hostHeader } }),
  );
  assert.equal(response.status, 308, from);
  const location = response.headers.get("location");
  assert.ok(location, from);
  const resolved = new URL(location, requestUrl);
  const expected = expectedParts(target);
  assert.equal(resolved.pathname, expected.pathname, from);
  assert.equal(resolved.search, expected.search, from);
  assert.equal(resolved.host, requestUrl.host, from);
  assert.equal(resolved.pathname.includes("evil.example"), false, from);
  assert.equal(resolved.search.includes("evil.example"), false, from);
  assert.equal(location.includes("redirect.invalid"), false, from);
}

async function main() {
  // Middleware only runs on matcher paths, so every redirect source must be listed there.
  const matched = new Set(middlewareConfig.matcher);
  for (const [from] of slugRedirectEntries()) {
    const path = from.split("?")[0];
    assert.ok(matched.has(path), `middleware.ts matcher is missing ${path}`);
  }

  for (const [from, target] of slugRedirectEntries()) {
    await assertMiddlewareTarget(from, target, "evil.example");
    await assertMiddlewareTarget(from, target, "shop.example");
    const poisoned = from.includes("?") ? `${from}&next=https://evil.example` : `${from}?next=https://evil.example`;
    const poisonedResponse = await middleware(
      new NextRequest(new URL(poisoned, "https://evil.example"), {
        headers: { host: "evil.example" },
      }),
    );
    assert.notEqual(poisonedResponse.status, 308, poisoned);
    assert.equal(poisonedResponse.headers.get("location"), null, poisoned);
  }

  const loadRedirects = nextConfig.redirects;
  if (!loadRedirects) throw new Error("next redirects are missing");
  const redirects = await loadRedirects();
  for (const rule of redirects) {
    assert.equal(rule.source.includes(":path"), false);
    assert.equal(rule.destination.includes(":path"), false);
    assert.equal(rule.destination.startsWith("/"), true);
    assert.equal(rule.destination.includes("joma-"), false);
  }

  console.log(`slug redirect rows ok: ${slugRedirectEntries().length} targets, host header ignored`);
  console.log("slug aliases ok: old and new slugs return FLOW-NEW, FLOW-OLD");
}

main();
