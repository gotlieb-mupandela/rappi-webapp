import { NextResponse } from "next/server";
import {
  BANNER_DEALS,
  BLACK_FRIDAY_DATES,
  BLACK_FRIDAY_ENDS_AT,
  dealImage,
  isBlackFridayLive,
  type BlackFridayDeal,
} from "@/lib/black-friday";
import ALL_DEALS from "@/lib/black-friday-deals.json";
import { LAYBY } from "@/lib/layby";
import { LAYBY_TERMS, LAYBY_TERMS_INTRO, LAYBY_TERMS_VERSION } from "@/lib/layby-terms";
import { toClientProduct } from "@/lib/listing-core";
import { cacheHeaders, enforceMobileRateLimit, methodNotAllowed } from "@/lib/mobile-feed-http";
import { getCatalog } from "@/lib/supabase/catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CACHE = "public, s-maxage=300, stale-while-revalidate=3600";

export function POST() {
  return methodNotAllowed();
}

/**
 * Promotions and rules for the mobile app, from the same sources as the website:
 * the Black Friday deals page and banner, layby rules and the Layby Agreement.
 */
export async function GET(request: Request) {
  const limited = await enforceMobileRateLimit(request, "promos");
  if (limited) return limited;

  const origin = new URL(request.url).origin;
  const live = isBlackFridayLive();
  const catalog = await getCatalog();
  const byCode = new Map(catalog.map((p) => [p.code, p]));
  const deals = live
    ? (ALL_DEALS as (BlackFridayDeal & { cutout?: boolean })[]).flatMap((d) => {
        const p = byCode.get(d.code);
        if (!p || p.available === false) return [];
        return [
          {
            code: d.code,
            title: d.title,
            label: d.label,
            offer: d.offer,
            kind: d.kind,
            group: d.group,
            price: p.price,
            inStock: (p.stockQty ?? p.totalQty ?? 0) > 0,
            image: d.cutout ? `${origin}${dealImage(d.code)}` : null,
            product: toClientProduct(p),
          },
        ];
      })
    : [];

  return NextResponse.json(
    {
      blackFriday: {
        live,
        dates: BLACK_FRIDAY_DATES,
        endsAt: new Date(BLACK_FRIDAY_ENDS_AT).toISOString(),
        banner: live ? BANNER_DEALS.map((d) => ({ ...d, image: `${origin}${dealImage(d.code)}` })) : [],
        deals,
      },
      layby: {
        rules: LAYBY,
        termsVersion: LAYBY_TERMS_VERSION,
        intro: LAYBY_TERMS_INTRO,
        sections: LAYBY_TERMS,
      },
    },
    { headers: cacheHeaders(CACHE) },
  );
}
