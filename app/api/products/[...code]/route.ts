import { NextResponse } from "next/server";
import { dealImage, isBlackFridayLive, productDeal } from "@/lib/black-friday";
import { toClientProduct } from "@/lib/listing-core";
import { getProduct } from "@/lib/products";
import { getCatalog, withCheckoutPrice } from "@/lib/supabase/catalog";

export const runtime = "nodejs";

type RouteContext = { params: Promise<{ code: string[] }> };

export async function GET(_request: Request, context: RouteContext) {
  const { code: parts } = await context.params;
  const code = parts.join("/").trim();
  const found = code ? getProduct(code, await getCatalog()) : undefined;

  if (!found || found.available === false) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  // The app shows the same Black Friday deal box as the product page.
  const product = await withCheckoutPrice(found);
  const deal = isBlackFridayLive() && !product.sellAs ? productDeal(product) : null;
  const origin = new URL(_request.url).origin;
  const blackFridayDeal = deal
    ? { title: deal.title, detail: deal.detail, giftImage: deal.gift ? `${origin}${dealImage(deal.gift)}` : null }
    : null;

  return NextResponse.json({ ...toClientProduct(product), blackFridayDeal }, {
    headers: {
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
    },
  });
}
