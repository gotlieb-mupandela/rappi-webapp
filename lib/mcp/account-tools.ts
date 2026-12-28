import "server-only";

import { toClientProduct } from "@/lib/listing-core";
import { buyableSizes, isSoldOut } from "@/lib/product-stock";
import { createAdminClient } from "@/lib/supabase/admin";
import { getFreshCheckoutProducts } from "@/lib/supabase/catalog";
import { trackingUrl } from "@/lib/tracking";
import type { Product } from "@/lib/types";
import { formatNad, requireUser, round2, siteBase, toolJson } from "./tool-helpers";
import type { McpToolDefinition } from "./types";

type CartDbRow = {
  id: string;
  product_id: string;
  size: string;
  qty: number;
  updated_at: string;
  products: {
    id: string;
    code: string;
    name: string;
    display_name: string | null;
    title: string | null;
    price: number;
    stock_qty: number;
    available: boolean;
    image_url: string | null;
  } | null;
};

export async function fetchUserCart(userId: string, base: string) {
  const db = createAdminClient();
  const { data, error } = await db
    .from("cart_items")
    .select("id, product_id, size, qty, updated_at, products(id, code, name, display_name, title, price, stock_qty, available, image_url)")
    .eq("user_id", userId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);

  const rows = (data ?? []) as unknown as CartDbRow[];
  const items = rows.map((row) => {
    const p = row.products;
    const unitPrice = Number(p?.price ?? 0);
    const lineTotal = round2(unitPrice * row.qty);
    const code = p?.code ?? row.product_id;
    return {
      itemId: row.id,
      productId: row.product_id,
      code,
      name: p?.display_name || p?.name || p?.title || code,
      size: row.size,
      qty: row.qty,
      unitPriceNad: unitPrice,
      lineTotalNad: lineTotal,
      available: p ? p.available !== false : false,
      url: `${base}/product/${encodeURIComponent(code)}`,
    };
  });

  const itemCount = items.reduce((s, it) => s + it.qty, 0);
  const subtotalNad = round2(items.reduce((s, it) => s + it.lineTotalNad, 0));

  return {
    currency: "NAD",
    itemCount,
    lineCount: items.length,
    subtotalNad,
    items,
    cartUrl: `${base}/cart`,
    checkoutUrl: `${base}/checkout`,
  };
}

export async function resolveProductRowByCode(rawCode: string): Promise<{
  id: string;
  code: string;
  fresh: Product;
} | null> {
  const code = rawCode.trim();
  if (!code) return null;

  const db = createAdminClient();
  const { data: exact } = await db
    .from("products")
    .select("id, code")
    .eq("code", code)
    .maybeSingle();

  let row = exact;
  if (!row) {
    const { data: ci } = await db
      .from("products")
      .select("id, code")
      .ilike("code", code)
      .limit(1)
      .maybeSingle();
    row = ci;
  }
  if (!row) return null;

  const freshMap = await getFreshCheckoutProducts([row.code]);
  const fresh = freshMap.get(row.code);
  if (!fresh) return null;
  return { id: row.id, code: row.code, fresh };
}

export function matchBuyableSize(product: Product, requestedSize: string): { size: string; stock: number } | null {
  const options = buyableSizes(product);
  const want = requestedSize.trim();
  if (!want) {
    return options.length === 1 ? options[0] : null;
  }
  return (
    options.find((o) => o.size === want) ??
    options.find((o) => o.size.toLowerCase() === want.toLowerCase()) ??
    null
  );
}

export const ACCOUNT_TOOLS: McpToolDefinition[] = [
  {
    name: "get_my_cart",
    title: "View my shopping cart",
    description:
      "Read the signed-in user's own RAPPI shopping cart (items, sizes, quantities, NAD prices, subtotal, and cart/checkout links). Strictly scoped to the signed-in account.",
    scope: "user",
    risk: "read",
    category: "account",
    sampleArgs: {},
    annotations: {
      title: "View my cart",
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
      const user = requireUser(ctx);
      if ("content" in user) return user;

      const base = siteBase(ctx.origin);
      const cart = await fetchUserCart(user.id, base);
      if (!cart.items.length) {
        return toolJson(`Your RAPPI cart is empty.\nShop: ${base}/shop`, cart);
      }

      const lines = cart.items.map(
        (it) => `- ${it.name} (${it.code}) · Size ${it.size} × ${it.qty} — ${formatNad(it.lineTotalNad)}`,
      );
      return toolJson(
        `Your RAPPI cart (${cart.itemCount} item${cart.itemCount === 1 ? "" : "s"}, subtotal ${formatNad(cart.subtotalNad)}):\n${lines.join("\n")}\nCart: ${cart.cartUrl}`,
        cart,
      );
    },
  },

  {
    name: "add_to_cart",
    title: "Add item to my cart",
    description:
      "Add a product (by SKU code, size, and quantity) to the signed-in user's own RAPPI shopping cart after verifying live stock. Strictly scoped to the signed-in account.",
    scope: "user",
    risk: "write",
    category: "account",
    sampleArgs: { code: "UV42304D3101", size: "JR", qty: 1 },
    annotations: {
      title: "Add to my cart",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      required: ["code"],
      additionalProperties: false,
      properties: {
        code: { type: "string", description: "Product SKU code (from search_products or get_product)." },
        size: {
          type: "string",
          description: "Exact in-stock size (optional only when the product has a single available size).",
        },
        qty: { type: "integer", minimum: 1, maximum: 99, description: "Quantity to add (default 1)." },
      },
    },
    async handler(args, ctx) {
      const user = requireUser(ctx);
      if ("content" in user) return user;

      const code = String(args.code ?? "").trim();
      const requestedSize = String(args.size ?? "").trim();
      const qty = Math.floor(Number(args.qty ?? 1));
      if (!code) return toolJson("Provide a product SKU code.", { error: "Missing code" }, true);
      if (!Number.isInteger(qty) || qty < 1 || qty > 99) {
        return toolJson("Quantity must be a whole number from 1 to 99.", { error: "Invalid qty" }, true);
      }

      const resolved = await resolveProductRowByCode(code);
      if (!resolved || resolved.fresh.available === false || isSoldOut(resolved.fresh)) {
        return toolJson(`Product "${code}" is unavailable or sold out.`, { error: "Unavailable" }, true);
      }

      const sizeRow = matchBuyableSize(resolved.fresh, requestedSize);
      if (!sizeRow) {
        const availableSizes = buyableSizes(resolved.fresh).map((s) => `${s.size} (${s.stock})`);
        return toolJson(
          requestedSize
            ? `Size "${requestedSize}" is not in stock for ${resolved.code}. Available sizes: ${availableSizes.join(", ")}.`
            : `Pick a size for ${resolved.code}. Available sizes: ${availableSizes.join(", ")}.`,
          { error: "Invalid size", availableSizes: buyableSizes(resolved.fresh) },
          true,
        );
      }

      const db = createAdminClient();
      const { data: existing } = await db
        .from("cart_items")
        .select("id, qty")
        .eq("user_id", user.id)
        .eq("product_id", resolved.id)
        .eq("size", sizeRow.size)
        .maybeSingle();

      const nextQty = (existing?.qty ?? 0) + qty;
      if (nextQty > sizeRow.stock || nextQty > 99) {
        const cap = Math.min(sizeRow.stock, 99);
        return toolJson(
          `Only ${cap} available for ${resolved.code} size ${sizeRow.size} (you already have ${existing?.qty ?? 0} in your cart).`,
          { error: "Insufficient stock", maxQty: cap },
          true,
        );
      }

      if (existing) {
        const { error } = await db
          .from("cart_items")
          .update({ qty: nextQty })
          .eq("id", existing.id)
          .eq("user_id", user.id);
        if (error) return toolJson(`Could not update cart: ${error.message}`, { error: error.message }, true);
      } else {
        const { error } = await db.from("cart_items").insert({
          user_id: user.id,
          product_id: resolved.id,
          size: sizeRow.size,
          qty: nextQty,
        });
        if (error) return toolJson(`Could not add to cart: ${error.message}`, { error: error.message }, true);
      }

      const base = siteBase(ctx.origin);
      const cart = await fetchUserCart(user.id, base);
      const clean = toClientProduct(resolved.fresh);
      return toolJson(
        `Added ${qty} × ${clean.displayName || clean.name} (${resolved.code}, size ${sizeRow.size}) to your cart. Cart subtotal: ${formatNad(cart.subtotalNad)} (${cart.itemCount} items).`,
        { added: { code: resolved.code, size: sizeRow.size, qty, totalQtyInCart: nextQty }, cart },
      );
    },
  },

  {
    name: "update_cart_item",
    title: "Update my cart item quantity",
    description:
      "Set a new quantity for an item in the signed-in user's own RAPPI cart (set qty to 0 to remove it). Strictly scoped to the signed-in account.",
    scope: "user",
    risk: "write",
    category: "account",
    sampleArgs: { code: "UV42304D3101", size: "JR", qty: 2 },
    annotations: {
      title: "Update cart item",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      required: ["code", "qty"],
      additionalProperties: false,
      properties: {
        code: { type: "string", description: "Product SKU code currently in your cart." },
        size: { type: "string", description: "Size in your cart (required if you have multiple sizes of this SKU)." },
        qty: { type: "integer", minimum: 0, maximum: 99, description: "New quantity (0 removes the item)." },
      },
    },
    async handler(args, ctx) {
      const user = requireUser(ctx);
      if ("content" in user) return user;

      const code = String(args.code ?? "").trim();
      const size = String(args.size ?? "").trim();
      const qty = Math.floor(Number(args.qty));
      if (!code || !Number.isInteger(qty) || qty < 0 || qty > 99) {
        return toolJson("Provide a valid SKU code and quantity (0–99).", { error: "Invalid input" }, true);
      }

      const base = siteBase(ctx.origin);
      const current = await fetchUserCart(user.id, base);
      const matches = current.items.filter(
        (it) =>
          it.code.toLowerCase() === code.toLowerCase() &&
          (!size || it.size.toLowerCase() === size.toLowerCase()),
      );
      if (!matches.length) {
        return toolJson(`No matching item "${code}"${size ? ` (size ${size})` : ""} found in your cart.`, { error: "Not in cart" }, true);
      }
      if (matches.length > 1) {
        return toolJson(
          `Multiple sizes of ${code} are in your cart (${matches.map((m) => m.size).join(", ")}). Specify \`size\`.`,
          { error: "Ambiguous size", sizes: matches.map((m) => m.size) },
          true,
        );
      }

      const target = matches[0];
      const db = createAdminClient();
      if (qty === 0) {
        const { error } = await db
          .from("cart_items")
          .delete()
          .eq("id", target.itemId)
          .eq("user_id", user.id);
        if (error) return toolJson(`Could not remove item: ${error.message}`, { error: error.message }, true);
        const cart = await fetchUserCart(user.id, base);
        return toolJson(
          `Removed ${target.name} (${target.code}, size ${target.size}) from your cart. Remaining items: ${cart.itemCount}.`,
          { removed: target, cart },
        );
      }

      const resolved = await resolveProductRowByCode(target.code);
      if (resolved) {
        const sizeRow = matchBuyableSize(resolved.fresh, target.size);
        if (!sizeRow || qty > sizeRow.stock) {
          return toolJson(
            `Only ${sizeRow?.stock ?? 0} in stock for ${target.code} size ${target.size}.`,
            { error: "Insufficient stock", maxQty: sizeRow?.stock ?? 0 },
            true,
          );
        }
      }

      const { error } = await db
        .from("cart_items")
        .update({ qty })
        .eq("id", target.itemId)
        .eq("user_id", user.id);
      if (error) return toolJson(`Could not update quantity: ${error.message}`, { error: error.message }, true);

      const cart = await fetchUserCart(user.id, base);
      return toolJson(
        `Updated ${target.name} (${target.code}, size ${target.size}) to qty ${qty}. Cart subtotal: ${formatNad(cart.subtotalNad)}.`,
        { updated: { code: target.code, size: target.size, qty }, cart },
      );
    },
  },

  {
    name: "remove_from_cart",
    title: "Remove item from my cart",
    description:
      "Remove a specific item (by SKU code + optional size, or item_id) from the signed-in user's own RAPPI cart. Strictly scoped to the signed-in account.",
    scope: "user",
    risk: "write",
    category: "account",
    sampleArgs: { code: "UV42304D3101" },
    annotations: {
      title: "Remove from my cart",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        item_id: { type: "string", description: "Cart item ID returned by get_my_cart." },
        code: { type: "string", description: "Product SKU code to remove." },
        size: { type: "string", description: "Optional size; omit to remove all sizes of that SKU from your cart." },
      },
    },
    async handler(args, ctx) {
      const user = requireUser(ctx);
      if ("content" in user) return user;

      const itemId = String(args.item_id ?? "").trim();
      const code = String(args.code ?? "").trim();
      const size = String(args.size ?? "").trim();
      if (!itemId && !code) {
        return toolJson("Provide `item_id` or `code` to remove from your cart.", { error: "Missing selector" }, true);
      }

      const base = siteBase(ctx.origin);
      const current = await fetchUserCart(user.id, base);
      const targets = current.items.filter((it) => {
        if (itemId) return it.itemId === itemId;
        return (
          it.code.toLowerCase() === code.toLowerCase() &&
          (!size || it.size.toLowerCase() === size.toLowerCase())
        );
      });

      if (!targets.length) {
        return toolJson("No matching item was found in your cart.", { removedCount: 0, cart: current });
      }

      const db = createAdminClient();
      const { error } = await db
        .from("cart_items")
        .delete()
        .eq("user_id", user.id)
        .in(
          "id",
          targets.map((t) => t.itemId),
        );
      if (error) return toolJson(`Could not remove item(s): ${error.message}`, { error: error.message }, true);

      const cart = await fetchUserCart(user.id, base);
      return toolJson(
        `Removed ${targets.length} line${targets.length === 1 ? "" : "s"} from your cart. Remaining: ${cart.itemCount} item${cart.itemCount === 1 ? "" : "s"} (${formatNad(cart.subtotalNad)}).`,
        { removedCount: targets.length, removed: targets, cart },
      );
    },
  },

  {
    name: "clear_my_cart",
    title: "Clear my shopping cart",
    description:
      "Remove all items from the signed-in user's own RAPPI shopping cart. Never touches any other user's cart.",
    scope: "user",
    risk: "write",
    category: "account",
    sampleArgs: {},
    annotations: {
      title: "Clear my cart",
      readOnlyHint: false,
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
      const user = requireUser(ctx);
      if ("content" in user) return user;

      const db = createAdminClient();
      const { data, error } = await db
        .from("cart_items")
        .delete()
        .eq("user_id", user.id)
        .select("id");
      if (error) return toolJson(`Could not clear your cart: ${error.message}`, { error: error.message }, true);

      const removedCount = data?.length ?? 0;
      return toolJson(
        removedCount > 0
          ? `Cleared your RAPPI cart (${removedCount} item line${removedCount === 1 ? "" : "s"} removed).`
          : "Your RAPPI cart is already empty.",
        { cleared: true, removedCount },
      );
    },
  },

  {
    name: "get_my_orders",
    title: "View my orders",
    description:
      "List the signed-in user's own RAPPI Sports Hub orders (status, items, totals in NAD, courier, and tracking links). Strictly scoped to the signed-in account.",
    scope: "user",
    risk: "read",
    category: "account",
    sampleArgs: { limit: 10 },
    annotations: {
      title: "View my orders",
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        limit: { type: "integer", minimum: 1, maximum: 25, description: "Max orders to return (default 10)." },
      },
    },
    async handler(args, ctx) {
      const user = requireUser(ctx);
      if ("content" in user) return user;

      const limit = Math.min(25, Math.max(1, Math.floor(Number(args.limit) || 10)));
      const db = createAdminClient();
      const { data, error } = await db
        .from("orders")
        .select("id, status, subtotal, shipping_cost, total, shipping_method, courier, tracking_number, created_at, order_items(code, name, size, qty, unit_price)")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(limit);
      if (error) return toolJson(`Could not load your orders: ${error.message}`, { error: error.message }, true);

      const orders = (data ?? []).map((o) => ({
        id: o.id,
        status: o.status,
        date: o.created_at.slice(0, 10),
        subtotalNad: Number(o.subtotal),
        shippingNad: Number(o.shipping_cost),
        totalNad: Number(o.total),
        shippingMethod: o.shipping_method,
        courier: o.courier,
        trackingNumber: o.tracking_number,
        trackingUrl: trackingUrl(o.courier, o.tracking_number),
        items: (o.order_items ?? []).map((it) => ({
          code: it.code,
          name: it.name,
          size: it.size,
          qty: it.qty,
          unitPriceNad: Number(it.unit_price),
        })),
      }));

      if (!orders.length) {
        return toolJson("You have no orders on your RAPPI account yet.", { orders: [] });
      }

      const lines = orders.map(
        (o) =>
          `- ${o.id} (${o.date}) — ${o.status} · ${formatNad(o.totalNad)} · ${o.items.length} item${o.items.length === 1 ? "" : "s"}${o.trackingNumber ? ` · Tracking: ${o.trackingNumber}` : ""}`,
      );
      return toolJson(`Your recent RAPPI orders (${orders.length}):\n${lines.join("\n")}`, { orders });
    },
  },

  {
    name: "get_my_wishlist",
    title: "View my wishlist",
    description:
      "List products saved to the signed-in user's own RAPPI wishlist with live prices and stock status. Strictly scoped to the signed-in account.",
    scope: "user",
    risk: "read",
    category: "account",
    sampleArgs: {},
    annotations: {
      title: "View my wishlist",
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
      const user = requireUser(ctx);
      if ("content" in user) return user;

      const base = siteBase(ctx.origin);
      const db = createAdminClient();
      const { data, error } = await db
        .from("wishlist_items")
        .select("product_id, created_at, products(id, code, name, display_name, title, price, stock_qty, available)")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false });
      if (error) return toolJson(`Could not load your wishlist: ${error.message}`, { error: error.message }, true);

      type WishRow = {
        product_id: string;
        created_at: string;
        products: {
          code: string;
          name: string;
          display_name: string | null;
          title: string | null;
          price: number;
          stock_qty: number;
          available: boolean;
        } | null;
      };

      const items = ((data ?? []) as unknown as WishRow[])
        .filter((r) => r.products)
        .map((r) => {
          const p = r.products!;
          return {
            code: p.code,
            name: p.display_name || p.name || p.title || p.code,
            priceNad: Number(p.price),
            inStock: p.available !== false && Number(p.stock_qty) > 0,
            url: `${base}/product/${encodeURIComponent(p.code)}`,
          };
        });

      if (!items.length) {
        return toolJson("Your RAPPI wishlist is empty.", { items: [] });
      }

      const lines = items.map(
        (it) => `- ${it.name} (${it.code}) — ${formatNad(it.priceNad)} · ${it.inStock ? "In stock" : "Sold out"} · ${it.url}`,
      );
      return toolJson(`Your RAPPI wishlist (${items.length}):\n${lines.join("\n")}`, { items });
    },
  },

  {
    name: "toggle_wishlist",
    title: "Save or remove wishlist item",
    description:
      "Add or remove a product SKU in the signed-in user's own RAPPI wishlist. Strictly scoped to the signed-in account.",
    scope: "user",
    risk: "write",
    category: "account",
    sampleArgs: { code: "UV42304D3101" },
    annotations: {
      title: "Toggle wishlist item",
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: false,
    },
    inputSchema: {
      type: "object",
      required: ["code"],
      additionalProperties: false,
      properties: {
        code: { type: "string", description: "Product SKU code." },
        action: {
          type: "string",
          enum: ["add", "remove", "toggle"],
          description: "Action to perform (default 'toggle').",
        },
      },
    },
    async handler(args, ctx) {
      const user = requireUser(ctx);
      if ("content" in user) return user;

      const code = String(args.code ?? "").trim();
      const action = String(args.action ?? "toggle").trim().toLowerCase();
      const resolved = await resolveProductRowByCode(code);
      if (!resolved) {
        return toolJson(`Product "${code}" was not found.`, { error: "Not found" }, true);
      }

      const db = createAdminClient();
      const { data: existing } = await db
        .from("wishlist_items")
        .select("product_id")
        .eq("user_id", user.id)
        .eq("product_id", resolved.id)
        .maybeSingle();

      const shouldRemove = action === "remove" || (action === "toggle" && Boolean(existing));
      if (shouldRemove) {
        if (existing) {
          await db.from("wishlist_items").delete().eq("user_id", user.id).eq("product_id", resolved.id);
        }
        return toolJson(`Removed ${resolved.code} from your wishlist.`, { saved: false, code: resolved.code });
      }

      if (!existing) {
        const { error } = await db.from("wishlist_items").insert({
          user_id: user.id,
          product_id: resolved.id,
        });
        if (error) return toolJson(`Could not save to wishlist: ${error.message}`, { error: error.message }, true);
      }
      return toolJson(`Saved ${resolved.code} to your wishlist.`, { saved: true, code: resolved.code });
    },
  },
];

ACCOUNT_TOOLS.push({
  name: "move_wishlist_to_cart",
  title: "Move wishlist item to my cart",
  description:
    "Move a product from the signed-in user's wishlist into their cart (checks live stock and size), then remove it from the wishlist unless keep_in_wishlist is true.",
  scope: "user",
  risk: "write",
  category: "account",
  sampleArgs: { code: "UV42304D3101", size: "M", qty: 1 },
  annotations: { title: "Wishlist to cart", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
  inputSchema: {
    type: "object",
    required: ["code"],
    additionalProperties: false,
    properties: {
      code: { type: "string", description: "SKU code from get_my_wishlist." },
      size: { type: "string", description: "Size to buy (optional when only one size is in stock)." },
      qty: { type: "integer", minimum: 1, maximum: 99 },
      keep_in_wishlist: { type: "boolean", description: "Keep it saved in the wishlist too (default false)." },
    },
  },
  async handler(args, ctx) {
    const user = requireUser(ctx);
    if ("content" in user) return user;
    const add = ACCOUNT_TOOLS.find((t) => t.name === "add_to_cart")!;
    const added = await add.handler({ code: args.code, size: args.size, qty: args.qty ?? 1 }, ctx);
    if (added.isError) return added;
    if (args.keep_in_wishlist !== true) {
      const resolved = await resolveProductRowByCode(String(args.code ?? ""));
      if (resolved) {
        await createAdminClient().from("wishlist_items").delete().eq("user_id", user.id).eq("product_id", resolved.id);
      }
    }
    const text = added.content[0]?.type === "text" ? added.content[0].text : "Added to your cart.";
    return toolJson(`${text}${args.keep_in_wishlist === true ? "" : " Removed from your wishlist."}`, {
      ...(added.structuredContent ?? {}),
      removedFromWishlist: args.keep_in_wishlist !== true,
    });
  },
});
