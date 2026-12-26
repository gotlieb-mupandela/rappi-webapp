import "server-only";

import { filterListing, toClientProduct } from "@/lib/listing-core";
import { metaSiteUrl } from "@/lib/meta/site";
import { buyableSizes, isSoldOut, totalStock } from "@/lib/product-stock";
import { getProduct } from "@/lib/products";
import { withCheckoutPrice } from "@/lib/supabase/catalog";
import { MCP_APP_RESOURCES, readMcpAppResource } from "./apps";
import { categoriesPayload, loadStorefrontCatalog, storeInfoPayload } from "./storefront-tools";
import type {
  McpResourceDescriptor,
  McpResourceReadResult,
  McpResourceTemplateDescriptor,
} from "./types";

export const STATIC_DATA_RESOURCES: McpResourceDescriptor[] = [
  {
    uri: "rappi://store/info",
    name: "store-info",
    title: "RAPPI Sports Hub Store Info",
    description: "Storefront contact details, shipping methods and rates in NAD, layby terms, and site URLs.",
    mimeType: "application/json",
  },
  {
    uri: "rappi://catalog/categories",
    name: "catalog-categories",
    title: "RAPPI Catalogue Categories",
    description: "Live sport categories, audiences, and type folders with active product counts.",
    mimeType: "application/json",
  },
  {
    uri: "rappi://catalog/summary",
    name: "catalog-summary",
    title: "RAPPI Catalogue Summary",
    description: "Active SKU count, price range in NAD, in-stock totals, and featured categories.",
    mimeType: "application/json",
  },
];

export const RESOURCE_TEMPLATES: McpResourceTemplateDescriptor[] = [
  {
    uriTemplate: "rappi://product/{code}",
    name: "product-by-code",
    title: "Product by SKU",
    description: "Live storefront details, pricing, and per-size stock for a single SKU code.",
    mimeType: "application/json",
  },
  {
    uriTemplate: "rappi://category/{slug}",
    name: "category-products",
    title: "Products in Category",
    description: "Top active products and facets for a category slug (e.g. football, sportswear, shoes).",
    mimeType: "application/json",
  },
];

export function listResources(): McpResourceDescriptor[] {
  return [...STATIC_DATA_RESOURCES, ...MCP_APP_RESOURCES];
}

export function listResourceTemplates(): McpResourceTemplateDescriptor[] {
  return RESOURCE_TEMPLATES;
}

function siteBase(origin?: string): string {
  return metaSiteUrl() || (origin || "https://www.rappisportshub.com").replace(/\/$/, "");
}

export async function readResource(uri: string, origin?: string): Promise<McpResourceReadResult | null> {
  const base = siteBase(origin);

  const app = readMcpAppResource(uri);
  if (app) {
    return { contents: [app] };
  }

  if (uri === "rappi://store/info") {
    return {
      contents: [
        {
          uri,
          mimeType: "application/json",
          text: JSON.stringify(storeInfoPayload(base), null, 2),
        },
      ],
    };
  }

  if (uri === "rappi://catalog/categories") {
    const data = await categoriesPayload(base);
    return {
      contents: [
        {
          uri,
          mimeType: "application/json",
          text: JSON.stringify(data, null, 2),
        },
      ],
    };
  }

  if (uri === "rappi://catalog/summary") {
    const catalog = await loadStorefrontCatalog();
    const active = filterListing(catalog, {});
    const prices = active.map((p) => Number(p.price)).filter((n) => Number.isFinite(n) && n > 0);
    const inStockCount = active.filter((p) => !isSoldOut(p)).length;
    const catData = await categoriesPayload(base);
    return {
      contents: [
        {
          uri,
          mimeType: "application/json",
          text: JSON.stringify(
            {
              currency: "NAD",
              totalActiveProducts: active.length,
              inStockProducts: inStockCount,
              minPriceNad: prices.length ? Math.min(...prices) : 0,
              maxPriceNad: prices.length ? Math.max(...prices) : 0,
              featuredCategories: catData.categories.filter((c) => c.featured),
              website: base,
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  const productMatch = /^rappi:\/\/product\/(.+)$/.exec(uri);
  if (productMatch) {
    const code = decodeURIComponent(productMatch[1]).trim();
    const catalog = await loadStorefrontCatalog();
    const found =
      getProduct(code, catalog) ?? catalog.find((p) => p.code.toLowerCase() === code.toLowerCase());
    if (!found || found.available === false) return null;
    const priced = await withCheckoutPrice(found).catch(() => found);
    const clean = toClientProduct(priced);
    return {
      contents: [
        {
          uri,
          mimeType: "application/json",
          text: JSON.stringify(
            {
              code: clean.code,
              name: clean.displayName || clean.name || clean.title,
              description: clean.description ?? "",
              category: clean.category,
              subcategory: clean.subcategory,
              gender: clean.gender ?? "unisex",
              line: clean.line,
              priceNad: Number(clean.price),
              inStock: !isSoldOut(clean),
              totalStock: totalStock(clean),
              sizes: clean.sizes?.length ? clean.sizes : buyableSizes(clean),
              url: `${base}/product/${encodeURIComponent(clean.code)}`,
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  const catMatch = /^rappi:\/\/category\/([a-z0-9-]+)$/i.exec(uri);
  if (catMatch) {
    const slug = catMatch[1].toLowerCase();
    const catalog = await loadStorefrontCatalog();
    const list = filterListing(catalog, { cat: slug });
    if (!list.length) return null;
    const top = list.slice(0, 20).map((p) => {
      const clean = toClientProduct(p);
      return {
        code: clean.code,
        name: clean.displayName || clean.name || clean.title,
        priceNad: Number(clean.price),
        inStock: !isSoldOut(clean),
        url: `${base}/product/${encodeURIComponent(clean.code)}`,
      };
    });
    return {
      contents: [
        {
          uri,
          mimeType: "application/json",
          text: JSON.stringify(
            {
              category: slug,
              totalProducts: list.length,
              currency: "NAD",
              products: top,
              url: `${base}/shop/${slug}`,
            },
            null,
            2,
          ),
        },
      ],
    };
  }

  return null;
}
