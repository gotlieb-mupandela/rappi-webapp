import "server-only";

import { isBlackFridayLive, productDeal } from "@/lib/black-friday";
import { typeFolderForSubcategory } from "@/lib/catalog";
import { filterListing } from "@/lib/listing-core";
import { isSoldOut, totalStock } from "@/lib/product-stock";
import { consumeRateLimit } from "@/lib/rate-limit";
import { EU_TO_UK, ukShoeSize } from "@/lib/shoe-sizes";
import { whatsappUrl } from "@/lib/site-contact";
import { sendStockNotifyConfirmationEmail } from "@/lib/stock-notify";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Product } from "@/lib/types";
import { MCP_APP_URIS } from "./apps";
import { loadStorefrontCatalog, summarizeClientProduct } from "./storefront-tools";
import { EMAIL_RE, formatNad, siteBase, textStr, toolError, toolJson } from "./tool-helpers";
import type { McpToolDefinition } from "./types";

const readAnnotations = (title: string) => ({
  title,
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
});

function findByCode(catalog: Product[], code: string) {
  const want = code.trim().toLowerCase();
  return catalog.find((p) => p.code.toLowerCase() === want) ?? null;
}

function listLines(items: ReturnType<typeof summarizeClientProduct>[]) {
  return items
    .map((p) => `- ${p.name} (${p.code}) — ${formatNad(p.priceNad)} · ${p.inStock ? "In stock" : "Sold out"}${p.availableSizes.length ? ` · ${p.availableSizes.slice(0, 6).join(", ")}` : ""} · ${p.url}`)
    .join("\n");
}

const isShoeSize = (s: string) => Boolean(ukShoeSize(s));

export const DISCOVERY_TOOLS: McpToolDefinition[] = [
  {
    name: "get_recommendations",
    title: "Similar items & goes well with",
    description:
      "Recommend products related to a SKU. mode 'similar': same type and audience at a similar price (alternatives, e.g. if a size is sold out). mode 'pairs': items from the same sport in other types that go well with it (e.g. socks and shin guards with boots).",
    scope: "public",
    risk: "read",
    category: "storefront",
    sampleArgs: { code: "SKU", mode: "similar", limit: 6 },
    annotations: readAnnotations("Recommendations"),
    _meta: { ui: { resourceUri: MCP_APP_URIS.productResults } },
    inputSchema: {
      type: "object",
      required: ["code"],
      additionalProperties: false,
      properties: {
        code: { type: "string", description: "SKU code to base recommendations on." },
        mode: { type: "string", enum: ["similar", "pairs"], description: "similar (default) or pairs." },
        size: { type: "string", description: "Only show items available in this size (similar mode)." },
        limit: { type: "integer", minimum: 1, maximum: 12, description: "Default 6." },
      },
    },
    async handler(args, ctx) {
      const base = siteBase(ctx.origin);
      const catalog = filterListing(await loadStorefrontCatalog(), {});
      const source = findByCode(catalog, textStr(args.code, 60));
      if (!source) return toolError(`Product "${textStr(args.code, 60)}" was not found.`);
      const mode = args.mode === "pairs" ? "pairs" : "similar";
      const limit = Math.min(12, Math.max(1, Math.floor(Number(args.limit) || 6)));
      const size = textStr(args.size, 20).toLowerCase();
      const folder = typeFolderForSubcategory(source.subcategory);
      const price = Number(source.price) || 1;
      const sameAudience = (p: Product) => p.gender === source.gender || p.gender === "unisex" || source.gender === "unisex";

      let picks: Product[];
      if (mode === "similar") {
        picks = catalog
          .filter((p) => p.code !== source.code && !isSoldOut(p) && p.subcategory === source.subcategory && sameAudience(p))
          .filter((p) => Math.abs(Number(p.price) - price) / price <= 0.5)
          .filter((p) => !size || p.sizes.some((s) => s.size.toLowerCase() === size && s.stock > 0))
          .sort((a, b) => Math.abs(Number(a.price) - price) - Math.abs(Number(b.price) - price));
      } else {
        // One or two best-stocked items from each other type in the same sport hub.
        const byFolder = new Map<string, Product[]>();
        for (const p of catalog) {
          if (p.code === source.code || isSoldOut(p) || p.category !== source.category || !sameAudience(p)) continue;
          const f = typeFolderForSubcategory(p.subcategory);
          if (f === folder) continue;
          byFolder.set(f, [...(byFolder.get(f) ?? []), p]);
        }
        // Accessories and equipment (socks, shin guards, balls, bags) pair best, then other clothing.
        const PAIR_FIRST = ["accessories", "equipment", "general"];
        const rank = (f: string) => (PAIR_FIRST.includes(f) ? PAIR_FIRST.indexOf(f) : PAIR_FIRST.length);
        const groups = [...byFolder.entries()]
          .sort((a, b) => rank(a[0]) - rank(b[0]))
          .map(([, g]) => g.sort((a, b) => totalStock(b) - totalStock(a)));
        picks = [];
        for (let round = 0; round < 2 && picks.length < limit; round++) {
          for (const g of groups) if (g[round] && picks.length < limit) picks.push(g[round]);
        }
      }

      const items = picks.slice(0, limit).map((p) => summarizeClientProduct(p, base));
      const label = mode === "similar" ? "Similar to" : "Goes well with";
      if (!items.length) return toolJson(`No ${mode === "similar" ? "similar items" : "matching extras"} in stock for ${source.code} right now.`, { products: [] });
      return toolJson(`${label} ${source.displayName || source.name} (${source.code}):\n${listLines(items)}`, {
        mode,
        source: source.code,
        currency: "NAD",
        products: items,
      });
    },
  },

  {
    name: "browse_collections",
    title: "New arrivals, specials & coming soon",
    description:
      "Browse curated collections: 'new' (new arrivals), 'specials' (items on offer, plus live promotions such as Black Friday deals), or 'coming_soon' (upcoming stock you can get alerts for). Optional category and audience filters.",
    scope: "public",
    risk: "read",
    category: "storefront",
    sampleArgs: { collection: "new", audience: "men", limit: 8 },
    annotations: readAnnotations("Browse collections"),
    _meta: { ui: { resourceUri: MCP_APP_URIS.productResults } },
    inputSchema: {
      type: "object",
      required: ["collection"],
      additionalProperties: false,
      properties: {
        collection: { type: "string", enum: ["new", "specials", "coming_soon"] },
        category: { type: "string", description: "Sport/category slug (see list_categories)." },
        audience: { type: "string", enum: ["men", "women", "kids"] },
        limit: { type: "integer", minimum: 1, maximum: 24, description: "Default 12." },
      },
    },
    async handler(args, ctx) {
      const base = siteBase(ctx.origin);
      const collection = String(args.collection);
      const limit = Math.min(24, Math.max(1, Math.floor(Number(args.limit) || 12)));
      const query = { cat: textStr(args.category, 60) || undefined, audience: textStr(args.audience, 20) || undefined };
      const all = await loadStorefrontCatalog();

      let picks: Product[];
      if (collection === "coming_soon") {
        picks = all.filter((p) => p.comingSoon && totalStock(p) === 0);
        if (query.cat) picks = picks.filter((p) => p.category === query.cat || p.hubs?.includes(query.cat!));
        if (query.audience) picks = picks.filter((p) => p.gender === query.audience || p.gender === "unisex");
      } else if (collection === "specials") {
        const offers = filterListing(all, query, { badges: ["offer"] });
        const deals = isBlackFridayLive() ? filterListing(all, query).filter((p) => !p.sellAs && productDeal(p)) : [];
        const seen = new Set<string>();
        picks = [...deals, ...offers].filter((p) => !seen.has(p.code) && (seen.add(p.code), true));
      } else if (collection === "new") {
        // Newest SKUs first (when each product was added), limited to what the shop shows and has in stock.
        const listed = new Map(filterListing(all, query).filter((p) => !isSoldOut(p)).map((p) => [p.code, p]));
        const { data: recent } = await createAdminClient()
          .from("products")
          .select("code")
          .eq("available", true)
          .gte("created_at", new Date(Date.now() - 90 * 86_400_000).toISOString())
          .order("created_at", { ascending: false })
          .limit(1000);
        const badged = filterListing(all, query, { badges: ["new"] });
        const seen = new Set<string>();
        picks = [...badged, ...(recent ?? []).map((r) => listed.get(r.code)).filter((p): p is Product => Boolean(p))].filter(
          (p) => !seen.has(p.code) && (seen.add(p.code), true),
        );
      } else {
        return toolError("collection must be new, specials or coming_soon.");
      }

      const items = picks.slice(0, limit).map((p) => {
        const s = summarizeClientProduct(p, base);
        const deal = collection === "specials" && isBlackFridayLive() && !p.sellAs ? productDeal(p) : null;
        return { ...s, deal: deal ? { title: deal.title, detail: deal.detail } : null };
      });
      const names = { new: "New arrivals", specials: "Specials", coming_soon: "Coming soon" } as Record<string, string>;
      if (!items.length) {
        const hint = collection === "specials" ? ` See current promotions: ${base}/promotions` : "";
        return toolJson(`${names[collection]}: nothing matches right now.${hint}`, { collection, products: [] });
      }
      return toolJson(
        `${names[collection]} (${picks.length}):\n${listLines(items)}${collection === "coming_soon" ? "\nUse notify_back_in_stock to get an email when one lands." : ""}`,
        { collection, total: picks.length, currency: "NAD", products: items },
      );
    },
  },

  {
    name: "get_size_guide",
    title: "Size guide & fit advice",
    description:
      "RAPPI size guide: Namibian (UK) vs EU shoe sizes, clothing letter sizes and fit advice. Pass a SKU code to see that product's sizes converted, with stock. Pass eu_size or uk_size to convert one shoe size.",
    scope: "public",
    risk: "read",
    category: "storefront",
    sampleArgs: { code: "SKU" },
    annotations: readAnnotations("Size guide"),
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        code: { type: "string", description: "Optional SKU code." },
        eu_size: { type: "string", description: "EU shoe size to convert, e.g. 42.5." },
        uk_size: { type: "string", description: "UK/Namibian shoe size to convert, e.g. 8." },
      },
    },
    async handler(args, ctx) {
      const base = siteBase(ctx.origin);
      const pairs = Object.entries(EU_TO_UK).sort((a, b) => Number(a[0]) - Number(b[0]));
      const shoeTable = pairs.map(([eu, uk]) => ({ eu, uk }));
      const advice = [
        "Shoes are made in EU sizes; the site shows the Namibian (UK) size.",
        "Clothing uses letter sizes (XS to XXL+). Between two sizes? Take the bigger one.",
        "Kids clothing sizes are shown per product.",
      ];
      const lines: string[] = [];

      const eu = textStr(args.eu_size, 8);
      const uk = textStr(args.uk_size, 8);
      if (eu) lines.push(EU_TO_UK[eu] ? `EU ${eu} = UK/Namibia ${EU_TO_UK[eu]}` : `EU ${eu} is not in our shoe chart.`);
      if (uk) {
        const match = pairs.filter(([, u]) => u === uk).map(([e]) => e);
        // Kids (EU 20-34.5) and adult (EU 35+) charts reuse UK numbers, so name both.
        const label = (e: string) => `EU ${e} (${Number(e) < 35 ? "kids" : "adult"})`;
        lines.push(match.length ? `UK/Namibia ${uk} = ${match.map(label).join(" or ")}` : `UK ${uk} is not in our shoe chart.`);
      }

      let product: Record<string, unknown> | null = null;
      const code = textStr(args.code, 60);
      if (code) {
        const p = findByCode(await loadStorefrontCatalog(), code);
        if (!p) return toolError(`Product "${code}" was not found.`);
        const sizes = p.sizes.map((s) => ({ size: s.size, uk: ukShoeSize(s.size), stock: s.stock }));
        const shoes = sizes.some((s) => isShoeSize(s.size));
        product = { code: p.code, name: p.displayName || p.name, sizes, footwear: shoes };
        lines.push(
          `${p.displayName || p.name} (${p.code}) sizes: ${
            sizes.map((s) => `${s.uk ? `UK ${s.uk} (EU ${s.size})` : s.size}${s.stock > 0 ? "" : " sold out"}`).join(", ") || "one size"
          }`,
        );
      }

      const ask = whatsappUrl("Hi RAPPI Sports Hub, I need help choosing a size.");
      return toolJson([...lines, ...advice, `Full guide: ${base}/size-guide`, ask ? `Still unsure? WhatsApp: ${ask}` : ""].filter(Boolean).join("\n"), {
        shoeSizes: shoeTable,
        advice,
        product,
        guideUrl: `${base}/size-guide`,
      });
    },
  },

  {
    name: "notify_back_in_stock",
    title: "Back-in-stock email alert",
    description:
      "Sign up for an email when a sold-out or coming-soon product (optionally a specific size) is back in stock. Uses the signed-in user's email, or the email given.",
    scope: "public",
    risk: "write",
    category: "storefront",
    sampleArgs: { code: "SKU", size: "M", email: "customer@example.com" },
    annotations: { title: "Back-in-stock alert", readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: "object",
      required: ["code"],
      additionalProperties: false,
      properties: {
        code: { type: "string" },
        size: { type: "string", description: "Optional size." },
        email: { type: "string", description: "Required if the user is not signed in." },
      },
    },
    async handler(args, ctx) {
      const code = textStr(args.code, 80);
      const size = textStr(args.size, 40);
      const product = findByCode(await loadStorefrontCatalog(), code);
      if (!product) return toolError(`Product "${code}" was not found.`);
      if (size && product.sizes.some((s) => s.size.toLowerCase() === size.toLowerCase() && s.stock > 0)) {
        return toolJson(`${product.code} size ${size} is in stock now. Add it to your cart instead.`, { inStock: true });
      }

      const email = (ctx.user?.email || textStr(args.email, 160)).toLowerCase();
      if (!EMAIL_RE.test(email)) return toolError("Ask the user for their email address.");
      if (!ctx.user) {
        const allowed = await consumeRateLimit(`stock-notify:${ctx.requestIp}`, 20, 3600).catch(() => true);
        if (!allowed) return toolError("Too many requests. Try again later.");
      }

      const db = createAdminClient();
      const name = product.displayName || product.name || product.code;
      const { data: existing } = await db
        .from("stock_notifications")
        .select("id")
        .ilike("email", email)
        .eq("product_code", product.code)
        .eq("size", size)
        .is("notified_at", null)
        .maybeSingle();
      if (existing) return toolJson(`You're already on the list for ${name}${size ? ` size ${size}` : ""}.`, { ok: true, alreadySubscribed: true });

      let customerName: string | null = null;
      if (ctx.user) {
        const { data: profile } = await db.from("profiles").select("full_name").eq("id", ctx.user.id).maybeSingle();
        customerName = profile?.full_name?.trim() || null;
      }
      const { error } = await db.from("stock_notifications").insert({
        user_id: ctx.user?.id ?? null,
        email,
        customer_name: customerName,
        product_code: product.code,
        product_name: name,
        size,
      });
      if (error && error.code !== "23505") return toolError("Could not save the alert.");
      await sendStockNotifyConfirmationEmail({ email, customerName, productCode: product.code, productName: name, size }).catch((err) =>
        console.error("mcp stock notify email", err),
      );
      return toolJson(`Done. We'll email ${email} when ${name}${size ? ` size ${size}` : ""} is back.`, { ok: true, email, code: product.code, size });
    },
  },
];
