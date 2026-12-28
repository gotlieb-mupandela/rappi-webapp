import "server-only";

import { dealImage, isBlackFridayLive, productDeal } from "@/lib/black-friday";
import { AUDIENCES, CATEGORIES, SUBCATEGORY_LABELS, TYPE_FOLDER_ORDER, typeFolderForSubcategory } from "@/lib/catalog";
import { parseShippingMethod } from "@/lib/checkout-lines";
import { checkoutPaymentQuote, laybyDealItems, laybyPaymentQuote, resolveCheckoutCountry } from "@/lib/checkout-quote";
import { fetchDhlTracking } from "@/lib/dhl";
import { discountRouteError } from "@/lib/discount";
import { resolveActiveDiscount } from "@/lib/discount-lookup";
import { resolveCheckoutLines } from "@/lib/dpo-cart";
import { LAYBY, laybyEligible, laybyPlan } from "@/lib/layby";
import { buildListing, filterListing, toClientProduct } from "@/lib/listing-core";
import { metaSiteUrl } from "@/lib/meta/site";
import { markDeliveredIfDhlSaysSo } from "@/lib/parcel-sync";
import { buyableSizes, isSoldOut, totalStock } from "@/lib/product-stock";
import { getProduct } from "@/lib/products";
import { consumeRateLimit } from "@/lib/rate-limit";
import { SHIPPING_METHODS } from "@/lib/shipping";
import { contactEmail, whatsappNumber, whatsappUrl } from "@/lib/site-contact";
import { canonicalQuerySlug, canonicalSlug } from "@/lib/slug-aliases";
import { alertStaff } from "@/lib/customer-requests";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCatalog, getCatalogLive, getFreshCheckoutProducts, getLiveCatalog, withCheckoutPrice } from "@/lib/supabase/catalog";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { isDhl, trackingUrl } from "@/lib/tracking";
import type { Product } from "@/lib/types";
import { MCP_APP_URIS } from "./apps";
import type { McpToolDefinition, McpToolResult } from "./types";

let cliCatalogMemo: { at: number; catalog: Product[] } | null = null;

export async function loadStorefrontCatalog(): Promise<Product[]> {
  if (process.env.NEXT_RUNTIME) {
    try {
      return await getCatalogLive();
    } catch {
      return getCatalog();
    }
  }
  if (cliCatalogMemo && Date.now() - cliCatalogMemo.at < 60_000) {
    return cliCatalogMemo.catalog;
  }
  // Outside Next.js (mcp-stdio / tests), bypass Next's unstable_cache cleanly.
  const catalog =
    process.env.NODE_ENV === "test" || !isSupabaseConfigured()
      ? await getCatalog()
      : await getLiveCatalog();
  cliCatalogMemo = { at: Date.now(), catalog };
  return catalog;
}

function siteBase(origin?: string): string {
  const configured = metaSiteUrl();
  if (configured) return configured;
  return (origin || "https://www.rappisportshub.com").replace(/\/$/, "");
}

function absoluteMediaUrl(raw: string | null | undefined, base: string): string | null {
  if (!raw) return null;
  if (/^https?:\/\//i.test(raw)) return raw;
  return `${base}${raw.startsWith("/") ? raw : `/${raw}`}`;
}

function productUrl(code: string, base: string): string {
  return `${base}/product/${encodeURIComponent(code)}`;
}

/** Caps are listed online as packs, but the shop sells single caps at a fixed price. */
export const SINGLE_CAP_PRICE_NAD = 260;

export function singleUnitOffer(p: Pick<Product, "subcategory" | "sellAs">) {
  if (p.subcategory !== "caps" || p.sellAs !== "pack") return null;
  return {
    priceNad: SINGLE_CAP_PRICE_NAD,
    note: `Single caps are N$${SINGLE_CAP_PRICE_NAD} each. Online checkout sells the pack; buy singles in store or via WhatsApp (contact_human).`,
  };
}

export function summarizeClientProduct(product: Product, base: string) {
  const clean = toClientProduct(product);
  const stock = totalStock(clean);
  const sizes = buyableSizes(clean).map((s) => s.size);
  return {
    code: clean.code,
    name: clean.displayName || clean.name || clean.title,
    category: clean.category,
    subcategory: clean.subcategory,
    subcategoryLabel: SUBCATEGORY_LABELS[clean.subcategory] ?? clean.subcategory,
    gender: clean.gender ?? "unisex",
    line: clean.line,
    priceNad: Number(clean.price),
    badge: clean.badge ?? null,
    inStock: !isSoldOut(clean),
    totalStock: stock,
    availableSizes: sizes,
    image: absoluteMediaUrl(clean.cardImage ?? clean.imageUrl, base),
    url: productUrl(clean.code, base),
    singleUnit: singleUnitOffer(clean),
  };
}

function toolJson(text: string, structuredContent: Record<string, unknown>, isError = false): McpToolResult {
  return {
    content: [{ type: "text", text }],
    structuredContent,
    ...(isError ? { isError: true } : {}),
  };
}

function textStr(v: unknown, max: number): string {
  return String(v ?? "").trim().slice(0, max);
}

function formatNad(n: number): string {
  return `N$${n.toLocaleString("en-NA", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

export function storeInfoPayload(base: string) {
  return {
    store: {
      name: "RAPPI Sports Hub",
      tagline: "GEAR UP. SHOW UP. LEVEL UP.",
      country: "Namibia",
      currency: "NAD",
      website: base,
      contactEmail: contactEmail(),
      whatsappNumber: whatsappNumber(),
      whatsappUrl: whatsappUrl("Hi RAPPI Sports Hub"),
      pages: {
        shop: `${base}/shop`,
        search: `${base}/search`,
        teamwear: `${base}/teamwear`,
        trackOrder: `${base}/track`,
        sizeGuide: `${base}/size-guide`,
        laybyTerms: `${base}/layby-terms`,
        returns: `${base}/returns`,
      },
    },
    shippingMethods: SHIPPING_METHODS.map((m) => ({
      id: m.id,
      name: m.name,
      costNad: m.cost,
    })),
    layby: {
      currency: "NAD",
      minimumOrderNad: LAYBY.MIN_ORDER,
      depositPercent: Math.round(LAYBY.DEPOSIT_RATE * 100),
      termMonths: LAYBY.TERM_MONTHS,
      minimumInstalmentNad: LAYBY.MIN_PAYMENT,
      freeCancelDays: LAYBY.FREE_CANCEL_DAYS,
      cancellationFeePercent: Math.round(LAYBY.FEE_RATE * 100),
    },
  };
}

export async function categoriesPayload(base: string) {
  const catalog = await loadStorefrontCatalog();
  const categories = CATEGORIES.map((c) => {
    const count = filterListing(catalog, { cat: c.slug }).length;
    return {
      slug: c.slug,
      name: c.name,
      blurb: c.blurb,
      featured: Boolean(c.featured),
      productCount: count,
      url: `${base}/shop/${c.slug}`,
    };
  }).filter((c) => c.productCount > 0);

  const audiences = AUDIENCES.map((a) => ({
    slug: a.slug,
    name: a.name,
    blurb: a.blurb,
    productCount: filterListing(catalog, { audience: a.slug }).length,
    url: `${base}/shop?audience=${a.slug}`,
  }));

  const groupCounts = new Map<string, number>();
  for (const p of filterListing(catalog, {})) {
    const key = canonicalSlug(typeFolderForSubcategory(p.subcategory));
    groupCounts.set(key, (groupCounts.get(key) ?? 0) + 1);
  }
  const typeGroups = TYPE_FOLDER_ORDER.filter((k) => (groupCounts.get(k) ?? 0) > 0).map((key) => ({
    key,
    productCount: groupCounts.get(key) ?? 0,
  }));

  return {
    totalActiveProducts: filterListing(catalog, {}).length,
    categories,
    audiences,
    typeGroups,
  };
}

export const STOREFRONT_TOOLS: McpToolDefinition[] = [
  {
    name: "search_products",
    title: "Search RAPPI catalogue",
    description:
      "Search RAPPI Sports Hub products by keyword, SKU code, category slug, type group (e.g. shirts, shoes, shorts, jackets, accessories, equipment), audience (men, women, kids), size, or maximum price in NAD (N$). Returns product cards, prices, available sizes, and shop URLs.",
    scope: "public",
    risk: "read",
    category: "storefront",
    sampleArgs: { query: "cap", max_price: 400, limit: 8 },
    annotations: {
      title: "Search products",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    _meta: {
      ui: {
        resourceUri: MCP_APP_URIS.productResults,
      },
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        query: { type: "string", description: "Search words or SKU code (e.g. 'football boots', 'cap', 'running')." },
        category: {
          type: "string",
          description: "Category slug from list_categories (e.g. 'football', 'sportswear', 'shoes', 'running-fitness').",
        },
        group: {
          type: "string",
          description: "Type group: shirts, jackets, swimwear, shorts, pants, dresses, skirts, bras, shoes, accessories, equipment.",
        },
        subcategory: { type: "string", description: "Specific subcategory slug (e.g. 'caps', 'boots', 'tees', 'balls')." },
        audience: { type: "string", enum: ["men", "women", "kids"], description: "Filter by audience." },
        size: { type: "string", description: "Filter by in-stock size (e.g. 'M', 'L', '42', 'ONE')." },
        max_price: { type: "number", description: "Maximum retail price in NAD (N$). Example: 300." },
        page: { type: "integer", minimum: 1, description: "Result page (default 1)." },
        limit: { type: "integer", minimum: 1, maximum: 24, description: "Items per page (1-24, default 12)." },
      },
    },
    async handler(args, ctx) {
      const base = siteBase(ctx.origin);
      const q = textStr(args.query, 120);
      const category = textStr(args.category, 60) || undefined;
      const group = canonicalQuerySlug(textStr(args.group, 60) || null);
      const sub = canonicalQuerySlug(textStr(args.subcategory, 60) || null);
      const audience = textStr(args.audience, 20) || undefined;
      const size = textStr(args.size, 30) || undefined;
      const maxNum = args.max_price !== undefined ? Number(args.max_price) : NaN;
      const max = Number.isFinite(maxNum) && maxNum > 0 ? String(maxNum) : undefined;
      const page = Math.max(1, Math.floor(Number(args.page) || 1));
      const limit = Math.min(24, Math.max(1, Math.floor(Number(args.limit) || 12)));

      const catalog = await loadStorefrontCatalog();
      const listing = buildListing(
        catalog,
        { q, cat: category, group, sub, audience, size, max, page },
        { pageSize: limit },
      );

      const items = listing.products.map((p) => summarizeClientProduct(p, base));
      const lines = items.map(
        (p) =>
          `- ${p.name} (${p.code}) — ${formatNad(p.priceNad)} · ${p.inStock ? `${p.totalStock} in stock` : "Sold out"}${p.availableSizes.length ? ` · Sizes: ${p.availableSizes.slice(0, 8).join(", ")}` : ""} · ${p.url}`,
      );
      const header = items.length
        ? `Found ${listing.total} product(s)${q ? ` for "${q}"` : ""} (page ${listing.page}/${listing.pageCount}):`
        : `No products matched${q ? ` "${q}"` : " those filters"}.`;

      return toolJson(`${header}${lines.length ? `\n${lines.join("\n")}` : ""}`, {
        query: q,
        total: listing.total,
        page: listing.page,
        pageCount: listing.pageCount,
        currency: "NAD",
        searchNote: listing.searchNote ?? null,
        products: items,
        facets: {
          categories: listing.facets.categories.slice(0, 10),
          audiences: listing.facets.audiences,
          sizes: listing.facets.sizes.slice(0, 20),
        },
      });
    },
  },

  {
    name: "get_product",
    title: "Get product by SKU",
    description:
      "Fetch full details, live checkout price, available sizes with stock counts, description, images, Black Friday deal (if active), and shop URL for one RAPPI SKU code.",
    scope: "public",
    risk: "read",
    category: "storefront",
    sampleArgs: { code: "" },
    annotations: {
      title: "Get product details",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    _meta: {
      ui: {
        resourceUri: MCP_APP_URIS.productDetail,
      },
    },
    inputSchema: {
      type: "object",
      required: ["code"],
      additionalProperties: false,
      properties: {
        code: { type: "string", description: "Exact product SKU code (e.g. from search_products)." },
      },
    },
    async handler(args, ctx) {
      const code = textStr(args.code, 80);
      if (!code) return toolJson("Provide a product SKU code.", { error: "Missing code" }, true);

      const base = siteBase(ctx.origin);
      const catalog = await loadStorefrontCatalog();
      const found =
        getProduct(code, catalog) ??
        catalog.find((p) => p.code.toLowerCase() === code.toLowerCase());

      if (!found || found.available === false) {
        return toolJson(`Product "${code}" was not found or is unavailable.`, { found: false, code }, true);
      }

      const priced = await withCheckoutPrice(found).catch(() => found);
      const clean = toClientProduct(priced);
      const deal = isBlackFridayLive() && !clean.sellAs ? productDeal(clean) : null;
      const blackFridayDeal = deal
        ? { title: deal.title, detail: deal.detail, giftImage: deal.gift ? `${base}${dealImage(deal.gift)}` : null }
        : null;

      const sizes = (clean.sizes?.length ? clean.sizes : buyableSizes(clean)).map((s) => ({
        size: s.size,
        stock: s.stock,
      }));
      const stock = totalStock(clean);

      const detail = {
        code: clean.code,
        name: clean.displayName || clean.name || clean.title,
        description: clean.description ?? "",
        category: clean.category,
        subcategory: clean.subcategory,
        subcategoryLabel: SUBCATEGORY_LABELS[clean.subcategory] ?? clean.subcategory,
        gender: clean.gender ?? "unisex",
        line: clean.line,
        priceNad: Number(clean.price),
        currency: "NAD",
        badge: clean.badge ?? null,
        sellAs: clean.sellAs ?? null,
        packSize: clean.packSize ?? null,
        inStock: !isSoldOut(clean),
        totalStock: stock,
        sizes,
        image: absoluteMediaUrl(clean.cardImage ?? clean.imageUrl, base),
        images: (clean.images ?? []).slice(0, 6).map((u) => absoluteMediaUrl(u, base)).filter(Boolean),
        url: productUrl(clean.code, base),
        blackFridayDeal,
        singleUnit: singleUnitOffer(clean),
      };

      const sizeText = sizes.map((s) => `${s.size}:${s.stock}`).join(", ") || "One size";
      const summary = [
        `${detail.name} (${detail.code})`,
        `Price: ${formatNad(detail.priceNad)}`,
        `Stock: ${detail.inStock ? `${detail.totalStock} total` : "Sold out"} (${sizeText})`,
        detail.description ? `Description: ${detail.description}` : null,
        blackFridayDeal ? `Deal: ${blackFridayDeal.title} — ${blackFridayDeal.detail}` : null,
        detail.singleUnit ? detail.singleUnit.note : null,
        `URL: ${detail.url}`,
      ]
        .filter(Boolean)
        .join("\n");

      return toolJson(summary, { found: true, product: detail });
    },
  },

  {
    name: "check_stock",
    title: "Check live SKU stock",
    description:
      "Check real-time per-size stock availability for 1 to 20 SKU codes directly from the live storefront database.",
    scope: "public",
    risk: "read",
    category: "storefront",
    sampleArgs: { codes: [] },
    annotations: {
      title: "Check live stock",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      required: ["codes"],
      additionalProperties: false,
      properties: {
        codes: {
          type: "array",
          minItems: 1,
          maxItems: 20,
          items: { type: "string" },
          description: "Array of 1 to 20 SKU codes to check.",
        },
      },
    },
    async handler(args) {
      const rawCodes = Array.isArray(args.codes) ? args.codes : [];
      const codes = [...new Set(rawCodes.map((c) => textStr(c, 64)).filter(Boolean))].slice(0, 20);
      if (!codes.length) {
        return toolJson("Provide between 1 and 20 SKU codes in `codes`.", { error: "Missing codes" }, true);
      }

      const fresh = await getFreshCheckoutProducts(codes);
      const stock: Record<string, { available: boolean; totalStock: number; sizes: Array<{ size: string; stock: number }> }> = {};
      const lines: string[] = [];

      for (const code of codes) {
        const product = fresh.get(code);
        if (!product || product.available === false) {
          stock[code] = { available: false, totalStock: 0, sizes: [] };
          lines.push(`- ${code}: Unavailable / not found`);
          continue;
        }
        const count = totalStock(product);
        const sizes =
          product.sizes?.length > 0
            ? product.sizes.map((s) => ({ size: s.size, stock: s.stock }))
            : [{ size: "SKU", stock: Math.max(0, product.stockQty ?? product.totalQty ?? 0) }];
        const available = count > 0;
        stock[code] = { available, totalStock: count, sizes };
        const inStockList = sizes.filter((s) => s.stock > 0).map((s) => `${s.size}(${s.stock})`).join(", ");
        lines.push(`- ${code}: ${available ? `${count} in stock [${inStockList}]` : "Sold out"}`);
      }

      return toolJson(`Live stock check:\n${lines.join("\n")}`, { stock });
    },
  },

  {
    name: "list_categories",
    title: "List shop categories",
    description:
      "List all RAPPI Sports Hub sport categories, audiences (men/women/kids), and clothing/footwear type groups with live product counts and URLs.",
    scope: "public",
    risk: "read",
    category: "storefront",
    sampleArgs: {},
    annotations: {
      title: "List categories",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
    async handler(_args, ctx) {
      const data = await categoriesPayload(siteBase(ctx.origin));
      const catLines = data.categories.map((c) => `- ${c.name} (${c.slug}): ${c.productCount} products — ${c.blurb}`);
      return toolJson(
        `RAPPI Sports Hub has ${data.totalActiveProducts} active products across ${data.categories.length} categories:\n${catLines.join("\n")}`,
        data,
      );
    },
  },

  {
    name: "get_checkout_quote",
    title: "Calculate checkout & layby quote",
    description:
      "Calculate an exact RAPPI Sports Hub checkout quote (live prices, stock check, shipping, discount code, active promotions, VAT by country, grand total in NAD, plus 3-month layby eligibility and instalments).",
    scope: "public",
    risk: "read",
    category: "orders",
    sampleArgs: {
      items: [{ code: "SKU", size: "M", qty: 1 }],
      shipping_method: "standard",
      country: "Namibia",
    },
    annotations: {
      title: "Calculate checkout quote",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    _meta: {
      ui: {
        resourceUri: MCP_APP_URIS.quoteSummary,
      },
    },
    inputSchema: {
      type: "object",
      required: ["items"],
      additionalProperties: false,
      properties: {
        items: {
          type: "array",
          minItems: 1,
          maxItems: 50,
          description: "Cart lines to price.",
          items: {
            type: "object",
            required: ["code", "size", "qty"],
            additionalProperties: false,
            properties: {
              code: { type: "string", description: "Product SKU code." },
              size: { type: "string", description: "Exact size from get_product or check_stock (use 'SKU' if no size run)." },
              qty: { type: "integer", minimum: 1, maximum: 99, description: "Quantity (1-99)." },
            },
          },
        },
        shipping_method: {
          type: "string",
          enum: ["standard", "express", "pickup"],
          description: "Shipping method (default 'standard').",
        },
        country: {
          type: "string",
          description: "Destination country for VAT calculation (default 'Namibia').",
        },
        discount_code: {
          type: "string",
          description: "Optional promo/discount code.",
        },
      },
    },
    async handler(args) {
      const shippingMethod = parseShippingMethod(args.shipping_method ?? "standard");
      if (!shippingMethod) {
        return toolJson("Invalid shipping_method. Choose standard, express, or pickup.", { error: "Invalid shipping_method" }, true);
      }
      const vatCountry = resolveCheckoutCountry(args.country ?? "Namibia", shippingMethod);
      if (!vatCountry) {
        return toolJson("Unsupported country for VAT quote.", { error: "Invalid country" }, true);
      }

      try {
        const [discount, lines] = await Promise.all([
          args.discount_code ? resolveActiveDiscount(args.discount_code) : Promise.resolve(null),
          resolveCheckoutLines(args.items),
        ]);
        const quote = checkoutPaymentQuote(lines, shippingMethod, vatCountry.name, undefined, discount);
        const lq = laybyPaymentQuote(lines, shippingMethod, vatCountry.name);
        const plan = laybyPlan(lq.total);
        const blockedBy = laybyDealItems(lines);
        const layby = {
          eligible: laybyEligible({ merchandise: lq.subtotal, currency: lq.currency }) && blockedBy.length === 0,
          blockedBy,
          subtotal: lq.subtotal,
          shipping: lq.shipping,
          vat: lq.vat,
          total: lq.total,
          deposit: plan.deposit,
          balance: plan.balance,
          monthly: plan.monthly,
          finalDue: plan.finalDue.toISOString(),
        };

        const payload = {
          ...quote,
          shippingMethod,
          country: vatCountry.name,
          layby,
        };
        const text = [
          `Checkout quote (${shippingMethod}, ${vatCountry.name}):`,
          ...quote.items.map((it) => `- ${it.code} (${it.size}) × ${it.qty}: ${formatNad(it.lineTotal)}`),
          `Subtotal: ${formatNad(quote.subtotal)}`,
          quote.discount ? `Discount (${quote.discount.code} ${quote.discount.rate}%): -${formatNad(quote.discount.amount)}` : null,
          `Shipping: ${formatNad(quote.shipping)}`,
          `VAT (${Math.round(quote.vat.rate * 100)}%): ${formatNad(quote.vat.amount)}`,
          `Total: ${formatNad(quote.total)} (${quote.currency})`,
          layby.eligible
            ? `Layby option: ${formatNad(layby.deposit)} deposit today (20%), then ${formatNad(layby.monthly)}/month × 3 months (total ${formatNad(layby.total)}).`
            : `Layby: Not eligible (minimum N$${LAYBY.MIN_ORDER} merchandise, NAD only, no Black Friday deal items).`,
        ]
          .filter(Boolean)
          .join("\n");

        return toolJson(text, payload);
      } catch (err) {
        const dErr = discountRouteError(err);
        if (dErr) return toolJson(dErr.error, { error: dErr.error }, true);
        const message = err instanceof Error ? err.message : "Could not calculate quote.";
        return toolJson(message, { error: message }, true);
      }
    },
  },

  {
    name: "track_order",
    title: "Track customer order",
    description:
      "Track a RAPPI Sports Hub order using BOTH the order ID (e.g. RSH...) and the checkout email address. Returns status, delivery estimate, courier, and live DHL tracking when available. Never discloses addresses or order items.",
    scope: "public",
    risk: "read",
    category: "orders",
    sampleArgs: { order_id: "RSH-0000", email: "customer@example.com" },
    annotations: {
      title: "Track order",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: true,
    },
    inputSchema: {
      type: "object",
      required: ["order_id", "email"],
      additionalProperties: false,
      properties: {
        order_id: { type: "string", description: "Order reference number (e.g. RSH...)." },
        email: { type: "string", description: "Email address used at checkout." },
      },
    },
    async handler(args, ctx) {
      const orderId = textStr(args.order_id, 40).toUpperCase();
      const email = textStr(args.email, 200).toLowerCase();
      if (!orderId || !email) {
        return toolJson("Both order_id and email are required to track an order.", { error: "Missing order_id or email" }, true);
      }
      if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
        return toolJson("Order tracking is unavailable right now.", { error: "Tracking unavailable" }, true);
      }

      const allowed = await consumeRateLimit(`mcp-order-track:${ctx.requestIp}`, 30, 3600).catch(() => false);
      if (!allowed) {
        return toolJson("Too many tracking attempts. Please wait and try again.", { error: "Rate limited" }, true);
      }

      const { data: order } = await createAdminClient()
        .from("orders")
        .select("id, email, city, status, created_at, due_at, shipping_method, courier, tracking_number")
        .eq("id", orderId)
        .maybeSingle();

      if (!order || order.email.trim().toLowerCase() !== email) {
        return toolJson("No order found matching that order number and email.", { found: false }, true);
      }

      const live =
        order.tracking_number && isDhl(order.courier, order.tracking_number)
          ? await fetchDhlTracking(order.tracking_number).catch(() => null)
          : null;
      const status = (await markDeliveredIfDhlSaysSo(order, live).catch(() => false)) ? "delivered" : order.status;

      const result = {
        found: true,
        id: order.id,
        status,
        createdAt: order.created_at,
        dueAt: order.due_at && new Date(order.due_at).getTime() > Date.now() ? order.due_at : null,
        pickup: /pickup/i.test(order.shipping_method ?? ""),
        courier: order.courier ?? (order.tracking_number && isDhl(null, order.tracking_number) ? "DHL" : null),
        trackingNumber: order.tracking_number,
        trackingUrl: trackingUrl(order.courier, order.tracking_number),
        live,
      };

      const lines = [
        `Order ${result.id}: ${result.status}`,
        result.pickup ? "Fulfillment: Hub pickup" : `Courier: ${result.courier ?? "Pending dispatch"}`,
        result.trackingNumber ? `Tracking: ${result.trackingNumber}${result.trackingUrl ? ` (${result.trackingUrl})` : ""}` : null,
        result.dueAt ? `Estimated by: ${result.dueAt.slice(0, 10)}` : null,
      ].filter(Boolean);

      return toolJson(lines.join("\n"), result);
    },
  },

  {
    name: "get_store_info",
    title: "Get store & shipping info",
    description:
      "Get RAPPI Sports Hub contact details, WhatsApp link, Namibia shipping methods & rates, 3-month layby terms, and key storefront URLs.",
    scope: "public",
    risk: "read",
    category: "storefront",
    sampleArgs: {},
    annotations: {
      title: "Get store info",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
    async handler(_args, ctx) {
      const info = storeInfoPayload(siteBase(ctx.origin));
      const shipping = info.shippingMethods
        .map((m) => `- ${m.name}: ${m.costNad === 0 ? "Free" : formatNad(m.costNad)}`)
        .join("\n");
      const text = [
        `${info.store.name} (${info.store.country}) — ${info.store.website}`,
        `Email: ${info.store.contactEmail} · WhatsApp: ${info.store.whatsappUrl}`,
        `Shipping:\n${shipping}`,
        `Layby: ${info.layby.depositPercent}% deposit today, ${info.layby.termMonths} months to pay, min order ${formatNad(info.layby.minimumOrderNad)} (NAD), ${info.layby.freeCancelDays}-day free cancellation.`,
      ].join("\n");
      return toolJson(text, info);
    },
  },

  {
    name: "request_teamwear_quote",
    title: "Submit teamwear quote request",
    description:
      "Submit a bulk teamwear / club / school kit quote request to RAPPI Sports Hub staff. Always confirm details with the user before calling this tool because it creates a lead record.",
    scope: "public",
    risk: "write",
    category: "orders",
    sampleArgs: {
      name: "Coach Example",
      email: "coach@club.na",
      phone: "+264 81 000 0000",
      organisation: "Windhoek Youth FC",
      sport: "Football",
      players: "22",
      sizes: "S-XL",
    },
    annotations: {
      title: "Submit teamwear quote request",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      required: ["name", "email", "phone", "organisation"],
      additionalProperties: false,
      properties: {
        name: { type: "string", description: "Contact person's full name." },
        email: { type: "string", description: "Valid contact email address." },
        phone: { type: "string", description: "Phone or WhatsApp number (at least 7 digits)." },
        organisation: { type: "string", description: "School, club, academy, or company name." },
        sport: { type: "string", description: "Sport (e.g. Football, Netball, Rugby, Athletics)." },
        players: { type: "string", description: "Approximate number of players or kits." },
        sizes: { type: "string", description: "Size range or breakdown." },
        needed_by: { type: "string", description: "Target date (YYYY-MM-DD)." },
        notes: { type: "string", description: "Colours, crest/printing notes, or preferred SKUs." },
        size_run: {
          type: "array",
          maxItems: 60,
          description: "Bulk size breakdown, e.g. 15 players: [{code:'SKU', size:'M', qty:5}, ...]. Use check_stock first.",
          items: {
            type: "object",
            required: ["size", "qty"],
            additionalProperties: false,
            properties: {
              code: { type: "string", description: "SKU code (optional if the same item for everyone)." },
              size: { type: "string" },
              qty: { type: "integer", minimum: 1, maximum: 999 },
            },
          },
        },
        personalisation: {
          type: "object",
          additionalProperties: false,
          description: "Custom printing. Staff price this in the quote.",
          properties: {
            names_numbers: {
              type: "array",
              maxItems: 100,
              items: {
                type: "object",
                additionalProperties: false,
                properties: { name: { type: "string" }, number: { type: "string" }, size: { type: "string" } },
              },
            },
            logo: { type: "string", description: "Logo/crest description and placement (e.g. club crest, left chest)." },
            logo_url: { type: "string", description: "Link to the logo file, if the user has one." },
            print_colour: { type: "string" },
          },
        },
      },
    },
    async handler(args, ctx) {
      const name = textStr(args.name, 120);
      const email = textStr(args.email, 160).toLowerCase();
      const phone = textStr(args.phone, 40);
      const organisation = textStr(args.organisation, 160);
      const sport = textStr(args.sport, 80);
      const players = textStr(args.players, 40);
      const sizes = textStr(args.sizes, 240) ||
        (Array.isArray(args.size_run)
          ? (args.size_run as Array<Record<string, unknown>>).map((r) => `${textStr(r.size, 20)}×${Math.floor(Number(r.qty) || 0)}`).join(", ").slice(0, 240)
          : "");
      const neededBy = textStr(args.needed_by, 20);
      const sizeRun = (Array.isArray(args.size_run) ? args.size_run : []) as Array<Record<string, unknown>>;
      const runLines = sizeRun
        .map((r) => ({ code: textStr(r.code, 60), size: textStr(r.size, 20), qty: Math.floor(Number(r.qty) || 0) }))
        .filter((r) => r.size && r.qty > 0);
      const runTotal = runLines.reduce((n, r) => n + r.qty, 0);
      const perso = (args.personalisation && typeof args.personalisation === "object" ? args.personalisation : {}) as Record<string, unknown>;
      const namesNumbers = (Array.isArray(perso.names_numbers) ? perso.names_numbers : []) as Array<Record<string, unknown>>;
      const persoLines = [
        ...namesNumbers.map((n) => `${textStr(n.name, 40) || "—"} #${textStr(n.number, 4) || "—"}${n.size ? ` (${textStr(n.size, 10)})` : ""}`),
        perso.logo ? `Logo: ${textStr(perso.logo, 300)}` : "",
        perso.logo_url ? `Logo file: ${textStr(perso.logo_url, 400)}` : "",
        perso.print_colour ? `Print colour: ${textStr(perso.print_colour, 60)}` : "",
      ].filter(Boolean);
      const notes = [
        phone ? `Phone/WhatsApp: ${phone}` : "",
        neededBy ? `Needed by: ${neededBy}` : "",
        textStr(args.notes, 2000),
        runLines.length ? `Size run (${runTotal} pcs):\n${runLines.map((r) => `${r.code ? `${r.code} ` : ""}${r.size} × ${r.qty}`).join("\n")}` : "",
        persoLines.length ? `Personalisation (staff to price):\n${persoLines.join("\n")}` : "",
      ]
        .filter(Boolean)
        .join("\n");

      if (!name || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return toolJson("Enter a valid contact name and email address.", { error: "Invalid name or email" }, true);
      }
      if (phone.replace(/\D/g, "").length < 7) {
        return toolJson("Enter a valid phone or WhatsApp number (at least 7 digits).", { error: "Invalid phone" }, true);
      }
      if (!organisation) {
        return toolJson("Enter the school, club, or organisation name.", { error: "Missing organisation" }, true);
      }
      if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
        return toolJson("Quote submission is temporarily unavailable.", { error: "Database unavailable" }, true);
      }

      const allowed = await consumeRateLimit(`mcp-teamwear-quote:${ctx.requestIp}`, 5, 3600).catch(() => false);
      if (!allowed) {
        return toolJson("Too many quote requests from this client. Try again later.", { error: "Rate limited" }, true);
      }

      const { error } = await createAdminClient().from("teamwear_quotes").insert({
        name,
        email,
        organisation,
        sport,
        players,
        sizes,
        notes,
      });
      if (error) {
        return toolJson("Could not save the teamwear quote request.", { error: "Insert failed" }, true);
      }
      await alertStaff(`New teamwear quote request · ${organisation}`, [
        `${name} (${email}, ${phone})`,
        [sport, players ? `${players} players` : ""].filter(Boolean).join(" · "),
        notes,
      ].filter(Boolean));

      return toolJson(
        `Teamwear quote request submitted for ${organisation}. RAPPI Sports Hub staff will reply to ${email}.`,
        { ok: true, organisation, sport, players },
      );
    },
  },
];
