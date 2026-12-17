"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { Gift, Truck } from "lucide-react";
import { ProductImage } from "@/components/product-image";
import { useLocale } from "@/components/locale-provider";
import { isBlackFridayLive } from "@/lib/black-friday";
import {
  CHRISTMAS_PATH,
  christmasProductBadge,
  isChristmasSeason,
  type ChristmasBadge,
  type ChristmasHeroTile,
} from "@/lib/christmas";
import { productHeading, productImageAlt } from "@/lib/copy";
import { listingCardCandidates } from "@/lib/media";
import type { Product } from "@/lib/types";
import { cn, productPath } from "@/lib/utils";

const noSubscribe = () => () => {};

/** Client-safe reactive check so static/ISR cached pages still auto-switch after 26 Dec. */
export function useChristmasLive(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => isChristmasSeason(),
    () => isChristmasSeason(),
  );
}

/** Real studio botanical evergreen sprig (transparent WebP) tucked softly into white header/footer corners. */
export function PineCornerPhoto({
  side = "left",
  className,
}: {
  side?: "left" | "right";
  className?: string;
}) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/christmas/pine-corner.webp"
      alt=""
      aria-hidden
      width={480}
      height={390}
      decoding="async"
      className={cn(
        "pointer-events-none select-none object-contain",
        side === "right" && "-scale-x-100",
        className,
      )}
    />
  );
}

/** Real studio dark evergreen + frosted pine + golden bokeh photography backdrop for holiday banners. */
export function ChristmasBannerPhoto({
  className,
  scrim = "left",
}: {
  className?: string;
  scrim?: "left" | "balanced";
}) {
  return (
    <div aria-hidden className={cn("pointer-events-none absolute inset-0 overflow-hidden", className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/christmas/banner-bg.webp"
        alt=""
        width={1344}
        height={756}
        decoding="async"
        className="h-full w-full max-w-none object-cover object-right"
      />
      <div
        className={cn(
          "absolute inset-0",
          scrim === "left"
            ? "bg-gradient-to-b from-[#081a10]/85 via-[#0a2115]/72 to-[#081a10]/82 sm:bg-gradient-to-r sm:from-[#081a10]/88 sm:via-[#0a2115]/55 sm:to-[#081a10]/20"
            : "bg-gradient-to-r from-[#081a10]/82 via-[#0a2115]/55 to-[#081a10]/45",
        )}
      />
    </div>
  );
}

/** Slim refined evergreen-crimson hairline divider + photographic pine sprigs for the footer top. */
export function ChristmasFooterRibbon() {
  const live = useChristmasLive();
  if (!live) return null;
  return (
    <div className="relative" aria-hidden>
      <div className="xmas-hairline w-full" />
      <PineCornerPhoto
        side="left"
        className="absolute left-0 top-0 hidden h-12 w-auto opacity-90 xl:block"
      />
      <PineCornerPhoto
        side="right"
        className="absolute right-0 top-0 hidden h-12 w-auto opacity-90 xl:block"
      />
    </div>
  );
}

/** Compact Holiday Dispatch & Walvis Bay Pickup link pill for the footer. */
export function ChristmasHolidayDispatchPill() {
  const live = useChristmasLive();
  const { market } = useLocale();
  if (!live) return null;
  const isFr = market === "eu";
  return (
    <Link
      href={CHRISTMAS_PATH}
      className="mt-3.5 inline-flex items-center gap-2 rounded-xl border border-[#d4e6d2] bg-[#f4faf3] px-3 py-1.5 text-[11px] leading-snug text-[#163822] transition-colors hover:border-[#0f2d1e]/40 hover:bg-[#eaf6e8] sm:rounded-full"
    >
      <Gift className="h-3.5 w-3.5 shrink-0 text-[#b91c1c]" strokeWidth={2} />
      <span>
        <strong className="font-bold">
          {isFr ? "Expédition Noël" : "Holiday Dispatch"}
        </strong>
        {" · "}
        <span className="hidden sm:inline">
          {isFr
            ? "Retrait gratuit ou livraison rapide"
            : "Free Walvis Bay Pickup & Namibia Delivery"}
        </span>
        <span className="sm:hidden">
          {isFr ? "Retrait gratuit au hub" : "Free Walvis Bay pickup"}
        </span>
      </span>
    </Link>
  );
}

/**
 * Slim deep-evergreen holiday announcement strip above the Layby strip on every storefront page.
 * Yields automatically if Black Friday is active or on checkout / /christmas.
 */
export function ChristmasTopStrip() {
  const live = useChristmasLive();
  const pathname = usePathname();
  const { market } = useLocale();

  if (!live || isBlackFridayLive()) return null;
  if (pathname?.startsWith("/checkout") || pathname === CHRISTMAS_PATH) return null;

  const isFr = market === "eu";

  return (
    <div className="bg-[#0b2216] text-white">
      <div className="flex h-8 items-center justify-center gap-1.5 overflow-hidden whitespace-nowrap px-2.5 text-[10.5px] sm:h-9 sm:gap-3 sm:px-3 sm:text-[12px]">
        <span className="font-bold uppercase tracking-[0.07em] text-[#e7be5b] sm:tracking-[0.1em]">
          <span className="hidden sm:inline">{isFr ? "Noël chez RAPPI" : "Christmas at RAPPI"}</span>
          <span className="sm:hidden">{isFr ? "Noël RAPPI" : "Christmas Gifts"}</span>
        </span>
        <span className="opacity-35" aria-hidden>
          ·
        </span>
        <span className="hidden text-white/85 sm:inline">
          {isFr
            ? "Idées cadeaux sport, retrait gratuit & livraison rapide"
            : "Curated gift picks · Free Walvis Bay pickup & delivery across Namibia"}
        </span>
        <span className="text-white/85 sm:hidden">
          {isFr ? "Retrait gratuit" : "Free pickup"}
        </span>
        <Link
          href={CHRISTMAS_PATH}
          className="ml-0.5 inline-flex shrink-0 items-center rounded-full bg-[#b91c1c] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.05em] text-white transition-colors hover:bg-[#991b1b] sm:px-3 sm:py-1 sm:text-[10.5px] sm:tracking-[0.06em]"
        >
          <span className="hidden sm:inline">{isFr ? "Voir les cadeaux →" : "Shop gifts →"}</span>
          <span className="sm:hidden">{isFr ? "Voir →" : "Shop →"}</span>
        </Link>
      </div>
    </div>
  );
}

/**
 * Compact luxury Christmas Gift Hub banner above the homepage 2×4 bento grid.
 * Uses real studio pine-and-bokeh photography and seamless product cards (no inner grey frame).
 */
export function ChristmasHeroBanner({ tiles }: { tiles: ChristmasHeroTile[] }) {
  const live = useChristmasLive();
  const { market } = useLocale();
  if (!live || isBlackFridayLive()) return null;

  const isFr = market === "eu";
  const shown = tiles.slice(0, 4);

  return (
    <div className="xmas-banner-surface relative mb-2 overflow-hidden rounded-2xl border border-[#0b2216]/15 px-3.5 py-3 text-white shadow-[0_8px_24px_rgba(8,26,16,0.16)] sm:mb-3 sm:px-6 sm:py-4 lg:px-7 lg:py-4">
      <ChristmasBannerPhoto scrim="left" />

      <div className="relative z-10 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
        <div className="min-w-0 lg:max-w-md lg:flex-none">
          <div className="flex items-center justify-between gap-2 sm:block">
            <div className="min-w-0">
              <p className="text-[9.5px] font-bold uppercase tracking-[0.16em] text-[#e7be5b] sm:text-[10px] sm:tracking-[0.18em]">
                {isFr ? "Boutique de Noël · Jusqu'au 26 déc." : "Christmas 2026 · Until 26 Dec"}
              </p>
              <h2 className="mt-0.5 font-[family-name:var(--font-oswald)] text-[24px] font-bold uppercase leading-[0.95] tracking-tight sm:text-[36px] xl:text-[42px]">
                {isFr ? (
                  <>
                    Noël <span className="text-[#e7be5b]">Gift Hub</span>
                  </>
                ) : (
                  <>
                    Christmas <span className="text-[#e7be5b]">Gift Hub</span>
                  </>
                )}
              </h2>
            </div>
            <Link
              href={CHRISTMAS_PATH}
              className="inline-flex h-9 shrink-0 items-center justify-center rounded-full bg-[#b91c1c] px-4 text-[11px] font-bold uppercase tracking-[0.06em] text-white shadow-xs transition-colors hover:bg-[#991b1b] sm:hidden"
            >
              {isFr ? "Cadeaux →" : "Shop →"}
            </Link>
          </div>
          <p className="mt-1 text-[11.5px] leading-snug text-white/85 sm:text-[13px] sm:leading-relaxed">
            <span className="hidden sm:inline">
              {isFr
                ? "Crampons, ballons, running & sacs · Retrait gratuit au hub"
                : "Boots, balls, running gear & bags · Free Walvis Bay pickup"}
            </span>
            <span className="sm:hidden">
              {isFr
                ? "Crampons, ballons & sacs · Retrait gratuit"
                : "Boots, balls, running & bags · Free pickup"}
            </span>
          </p>
          <div className="mt-3 hidden sm:block">
            <Link
              href={CHRISTMAS_PATH}
              className="inline-flex min-h-10 items-center justify-center rounded-full bg-[#b91c1c] px-6 text-xs font-bold uppercase tracking-[0.08em] text-white shadow-xs transition-colors hover:bg-[#991b1b]"
            >
              {isFr ? "Voir les cadeaux →" : "Shop Christmas Gifts →"}
            </Link>
          </div>
        </div>

        {shown.length > 0 ? (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-2.5 lg:flex lg:items-center lg:gap-2.5">
            {shown.map(({ product, tagEn, tagFr }, idx) => {
              const sources = listingCardCandidates(product);
              const src = sources[0] ?? "";
              const showPill = idx === 0 || idx === 3;
              const label = isFr ? tagFr : tagEn;
              return (
                <Link
                  key={product.code}
                  href={productPath(product.code)}
                  prefetch={false}
                  className={cn(
                    "group relative flex aspect-[5/4] items-center justify-center overflow-hidden rounded-xl bg-[#f3f4f6] shadow-sm ring-1 ring-white/25 transition-transform duration-200 hover:-translate-y-0.5 sm:aspect-square lg:h-[84px] lg:w-[84px] xl:h-[92px] xl:w-[92px]",
                    idx === 3 && "hidden sm:flex",
                  )}
                  title={productHeading(product)}
                >
                  <ProductImage
                    product={product}
                    src={src}
                    sources={sources}
                    alt={productImageAlt(product)}
                    className="h-full w-full object-contain p-1.5 transition-transform duration-300 group-hover:scale-105"
                    fallbackClassName="h-full w-full"
                    sizes="96px"
                    width={160}
                    height={160}
                    priority={idx < 3}
                  />
                  {showPill ? (
                    <span className="absolute left-1.5 top-1.5 rounded-full bg-[#b91c1c] px-1.5 py-0.5 text-[7.5px] font-bold uppercase leading-none tracking-[0.04em] text-white sm:text-[8px]">
                      {label}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Crisp minimal pill badge for select curated gift cards across the storefront. */
export function ChristmasCardBadge({ badge }: { badge: ChristmasBadge }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[8px] font-bold uppercase leading-none tracking-[0.08em] text-white shadow-xs sm:px-2.5 sm:py-1 sm:text-[9px] sm:tracking-[0.1em]",
        badge.kind === "top" ? "bg-[#0b2216]" : "bg-[#b91c1c]",
      )}
    >
      {badge.label}
    </span>
  );
}

/**
 * Refined holiday gift & pickup callout on Product Detail Pages (`/product/[...code]`).
 */
export function ChristmasProductNote({
  product,
  soldOut,
}: {
  product: Product;
  soldOut: boolean;
}) {
  const live = useChristmasLive();
  const { market } = useLocale();
  if (!live || soldOut) return null;

  const isFr = market === "eu";
  const badge = christmasProductBadge(product, market);

  return (
    <div className="mt-4 overflow-hidden rounded-xl border border-[#d8e6d6] bg-[#f7fbf6]">
      <div className="xmas-hairline w-full" aria-hidden />
      <div className="flex items-start gap-3 px-4 py-3">
        <span className="mt-0.5 flex h-8 w-8 flex-none items-center justify-center rounded-full bg-[#0b2216] text-[#e7be5b]">
          <Gift className="h-4 w-4" aria-hidden />
        </span>
        <div className="min-w-0 text-sm leading-relaxed">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-[#0b2216]">
              {badge
                ? isFr
                  ? "Idée cadeau de Noël RAPPI"
                  : "RAPPI Christmas Gift Pick"
                : isFr
                  ? "Livraison & retrait des fêtes"
                  : "Christmas Pickup & Namibia Delivery"}
            </span>
            {badge ? <ChristmasCardBadge badge={badge} /> : null}
          </div>
          <p className="mt-0.5 text-xs leading-5 text-[#3b5241] sm:text-[13px]">
            {isFr
              ? "Retrait gratuit ou livraison suivie."
              : "Free Walvis Bay hub pickup, or tracked delivery across Namibia."}
          </p>
          <Link
            href={CHRISTMAS_PATH}
            className="mt-1 inline-block text-xs font-semibold text-[#b91c1c] underline underline-offset-2 hover:text-[#991b1b]"
          >
            {isFr ? "Voir la boutique de Noël →" : "Browse Gift Hub →"}
          </Link>
        </div>
      </div>
    </div>
  );
}

/** Compact holiday dispatch banner for Cart and Checkout pages. */
export function ChristmasCartNote({ compact = false }: { compact?: boolean }) {
  const live = useChristmasLive();
  const { market } = useLocale();
  if (!live) return null;
  const isFr = market === "eu";

  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#d4e6d2] bg-[#f4faf3] px-4 text-xs text-[#163822]",
        compact ? "py-2.5" : "py-3 sm:text-sm",
      )}
    >
      <div className="flex items-center gap-2.5">
        <Truck className="h-4 w-4 flex-none text-[#b91c1c]" aria-hidden />
        <span>
          <strong className="font-semibold">
            {isFr ? "Commandes de Noël" : "Holiday Dispatch"}
          </strong>
          {" · "}
          {isFr
            ? "Retrait gratuit au hub ou livraison rapide."
            : "Free Walvis Bay hub pickup or tracked delivery across Namibia."}
        </span>
      </div>
      <Link
        href={CHRISTMAS_PATH}
        className="font-semibold text-[#b91c1c] underline underline-offset-2 hover:text-[#991b1b]"
      >
        {isFr ? "Ajouter un cadeau →" : "Add another gift →"}
      </Link>
    </div>
  );
}
