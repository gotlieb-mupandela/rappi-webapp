import { NextResponse } from "next/server";
import { dealImage, isBlackFridayLive, productDeal } from "@/lib/black-friday";
import { productDescription } from "@/lib/copy";
import { makeT } from "@/lib/i18n/translate";
import { toClientProduct } from "@/lib/listing-core";
import { withFullResProductImages } from "@/lib/media";
import { offlineCatalog } from "@/lib/offline-catalog";
import { getProduct } from "@/lib/products";
import { withCatalogSizes } from "@/lib/sizes";
import { getCatalog, getCatalogLive, withCheckoutPrice } from "@/lib/supabase/catalog";
import { decodeProductCode } from "@/lib/utils";
import { isDeliberatelyHidden, isZeroStockVisible } from "@/lib/visibility";

export const runtime = "nodejs";

const tEn = makeT("na");
const tFr = makeT("eu");

type RouteContext = { params: Promise<{ code: string[] }> };

export async function GET(_request: Request, context: RouteContext) {
  const { code: parts } = await context.params;
  const code = decodeProductCode(parts).trim();
  const found = code
    ? (getProduct(code, await getCatalog()) ?? getProduct(code, await getCatalogLive()))
    : undefined;

  if (
    !found ||
    isDeliberatelyHidden(found) ||
    (found.available === false && !isZeroStockVisible(found) && !found.comingSoon)
  ) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  const baked = code ? getProduct(code, offlineCatalog) : undefined;
  // The app shows the same Black Friday deal box, prices, full-res gallery, and sizes as the PDP.
  const priced = await withCheckoutPrice(found);
  const product = withFullResProductImages(withCatalogSizes(priced, { live: !baked }));
  const deal = isBlackFridayLive() && !product.sellAs ? productDeal(product) : null;
  const origin = new URL(_request.url).origin;
  const blackFridayDeal = deal
    ? { title: deal.title, detail: deal.detail, giftImage: deal.gift ? `${origin}${dealImage(deal.gift)}` : null }
    : null;

  const client = toClientProduct(product);
  const description = productDescription(product, { t: tEn, market: "na" });
  const descriptionFr = productDescription(product, { t: tFr, market: "eu" });

  return NextResponse.json(
    {
      ...client,
      description,
      descriptionFr,
      comingSoon: Boolean(product.comingSoon),
      blackFridayDeal,
    },
    {
      headers: {
        "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
      },
    },
  );
}
