"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { Gift, Sparkles, Truck } from "lucide-react";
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

/** Playful, clean red Santa hat perched on the top curve of the RAPPI `R` mark. */
export function SantaHatOverlay({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 46"
      aria-hidden
      className={cn(
        "pointer-events-none absolute -top-[18%] left-[44%] h-[44%] w-auto select-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.22)]",
        className,
      )}
    >
      {/* Crimson hat body */}
      <path
        d="M8 31 C11 12, 29 3, 46 8 C52 10, 56 16, 56 24 C50 18, 43 17, 37 22 C35 25, 36 29, 38 31 Z"
        fill="#c41e3a"
      />
      {/* Subtle darker shadow fold */}
      <path
        d="M15 29 C19 16, 32 10, 44 12 C37 15, 31 21, 32 29 Z"
        fill="#9f1239"
        opacity="0.38"
      />
      {/* Fluffy white brim */}
      <rect x="4" y="27" width="38" height="10" rx="5" fill="#ffffff" stroke="#e5e7eb" strokeWidth="1.2" />
      {/* Fluffy pom-pom */}
      <circle cx="56" cy="25" r="6" fill="#ffffff" stroke="#e5e7eb" strokeWidth="1.2" />
    </svg>
  );
}

/** Delicate frosted pine needles + tiny warm golden fairy lights tucked cleanly into corners. */
export function PineCornerSprig({
  side = "left",
  tone = "light",
  className,
}: {
  side?: "left" | "right";
  /** `light` for white navbar/footer, `dark` for deep forest-green hero banners. */
  tone?: "light" | "dark";
  className?: string;
}) {
  const leafDark = tone === "dark" ? "#1d5b37" : "#1f5133";
  const leafMid = tone === "dark" ? "#2f7a49" : "#2f6b43";
  const leafLight = tone === "dark" ? "#4e9d63" : "#4b8b5b";

  return (
    <svg
      viewBox="0 0 180 72"
      aria-hidden
      className={cn(
        "pointer-events-none select-none",
        side === "right" && "-scale-x-100",
        className,
      )}
    >
      {/* Main pine boughs */}
      <g strokeLinecap="round">
        <path d="M-8 6 Q42 14 96 4" stroke={leafDark} strokeWidth="2.8" fill="none" />
        <path d="M-6 18 Q36 30 74 22" stroke={leafMid} strokeWidth="2.4" fill="none" />
        <path d="M-4 4 Q22 36 42 56" stroke={leafDark} strokeWidth="2.4" fill="none" />

        {/* Needles along top bough */}
        {[12, 22, 32, 42, 52, 62, 72, 82].map((x, idx) => (
          <g key={`t-${x}`}>
            <line
              x1={x}
              y1={8 + (idx % 2)}
              x2={x + 9}
              y2={1 + (idx % 3)}
              stroke={idx % 2 === 0 ? leafLight : leafMid}
              strokeWidth="1.6"
            />
            <line
              x1={x}
              y1={10}
              x2={x + 6}
              y2={20 - (idx % 3)}
              stroke={leafDark}
              strokeWidth="1.5"
            />
          </g>
        ))}

        {/* Needles along mid bough */}
        {[10, 20, 30, 40, 50, 60].map((x, idx) => (
          <g key={`m-${x}`}>
            <line
              x1={x}
              y1={20 + idx * 0.8}
              x2={x + 10}
              y2={15 + idx * 0.6}
              stroke={leafLight}
              strokeWidth="1.5"
            />
            <line
              x1={x}
              y1={22 + idx * 0.8}
              x2={x + 5}
              y2={32 + idx * 0.6}
              stroke={leafMid}
              strokeWidth="1.4"
            />
          </g>
        ))}

        {/* Needles along left drooping sprig */}
        {[14, 24, 34, 44].map((y, idx) => (
          <g key={`d-${y}`}>
            <line x1={6 + idx * 6} y1={y} x2={18 + idx * 6} y2={y - 4} stroke={leafLight} strokeWidth="1.5" />
            <line x1={5 + idx * 6} y1={y + 2} x2={1 + idx * 5} y2={y + 12} stroke={leafMid} strokeWidth="1.4" />
          </g>
        ))}
      </g>

      {/* Subtle crimson holly berries */}
      <circle cx="24" cy="18" r="2.7" fill="#c41e3a" />
      <circle cx="30" cy="21" r="2.3" fill="#dc2626" />
      <circle cx="26" cy="24" r="2.1" fill="#9f1239" />

      {/* Warm golden fairy light wire + glowing dots */}
      <path
        d="M2 24 Q44 36 86 14 Q118 2 152 12"
        fill="none"
        stroke={tone === "dark" ? "rgba(246,225,164,0.45)" : "rgba(180,130,40,0.35)"}
        strokeWidth="1"
      />
      {[
        { cx: 34, cy: 28, r: 2.6 },
        { cx: 66, cy: 23, r: 2.8 },
        { cx: 102, cy: 9, r: 2.4 },
        { cx: 134, cy: 10, r: 2.2 },
      ].map((pt, i) => (
        <g key={i} className="xmas-light-dot">
          <circle cx={pt.cx} cy={pt.cy} r={pt.r * 2.5} fill="#f7d87c" opacity={tone === "dark" ? "0.28" : "0.2"} />
          <circle cx={pt.cx} cy={pt.cy} r={pt.r} fill="#fde68a" />
        </g>
      ))}
    </svg>
  );
}

/** Subtle geometric snowflake cluster for open whitespace (footer corner, banner accents). */
export function ChristmasSnowWatermark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" aria-hidden className={cn("pointer-events-none select-none", className)}>
      <g stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" fill="none">
        {/* Large snowflake */}
        <g transform="translate(82 80)">
          <line x1="-24" y1="0" x2="24" y2="0" />
          <line x1="0" y1="-24" x2="0" y2="24" />
          <line x1="-17" y1="-17" x2="17" y2="17" />
          <line x1="-17" y1="17" x2="17" y2="-17" />
          <path d="M-16 -5 L-11 0 L-16 5 M16 -5 L11 0 L16 5 M-5 -16 L0 -11 L5 -16 M-5 16 L0 11 L5 16" />
        </g>
        {/* Medium snowflake */}
        <g transform="translate(32 42) scale(0.58)">
          <line x1="-22" y1="0" x2="22" y2="0" />
          <line x1="0" y1="-22" x2="0" y2="22" />
          <line x1="-15" y1="-15" x2="15" y2="15" />
          <line x1="-15" y1="15" x2="15" y2="-15" />
        </g>
        {/* Tiny star */}
        <g transform="translate(94 28) scale(0.35)">
          <line x1="-16" y1="0" x2="16" y2="0" />
          <line x1="0" y1="-16" x2="0" y2="16" />
        </g>
      </g>
    </svg>
  );
}

/** Warm overhead fairy light string draped neatly across the top of dark editorial banners. */
export function ChristmasFairyString({ className }: { className?: string }) {
  const bulbs = [
    [60, 14], [140, 22], [220, 26], [300, 23], [380, 16], [460, 18],
    [540, 26], [620, 30], [700, 26], [780, 18], [860, 20], [940, 28],
    [1020, 31], [1100, 26], [1180, 18], [1260, 22], [1340, 29], [1410, 24],
  ];
  return (
    <svg
      viewBox="0 0 1440 56"
      preserveAspectRatio="none"
      aria-hidden
      className={cn("pointer-events-none absolute inset-x-0 top-0 h-10 w-full select-none sm:h-12", className)}
    >
      <path
        d="M0 8 Q220 38 420 14 Q620 42 820 16 Q1020 42 1220 16 Q1340 36 1440 22"
        fill="none"
        stroke="rgba(255, 243, 204, 0.35)"
        strokeWidth="1.4"
      />
      {bulbs.map(([cx, cy], idx) => (
        <g key={idx} className="xmas-light-dot">
          <circle cx={cx} cy={cy} r="9" fill="#fde68a" opacity="0.22" />
          <circle cx={cx} cy={cy} r="3.4" fill="#fef3c7" opacity="0.92" />
        </g>
      ))}
    </svg>
  );
}

/** Tiny crimson gift-bow accent tucked on the corner of quick-add buttons for gift-picked products. */
export function ChristmasBagBow({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 18"
      aria-hidden
      className={cn("pointer-events-none h-3.5 w-4 select-none", className)}
    >
      <path
        d="M12 9 C8 2, 1 3, 3 9 C4 12, 9 11, 12 9 Z"
        fill="#c41e3a"
      />
      <path
        d="M12 9 C16 2, 23 3, 21 9 C20 12, 15 11, 12 9 Z"
        fill="#dc2626"
      />
      <circle cx="12" cy="9" r="2.2" fill="#9f1239" />
      <path d="M10.5 10.5 L7.5 16.5 M13.5 10.5 L16.5 16.5" stroke="#c41e3a" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

/** Slim crimson/evergreen/gold festive ribbon divider + corner pine sprigs for the footer top. */
export function ChristmasFooterRibbon() {
  const live = useChristmasLive();
  if (!live) return null;
  return (
    <div className="relative" aria-hidden>
      <div className="xmas-ribbon-bar w-full" />
      <PineCornerSprig
        side="left"
        tone="light"
        className="absolute left-0 top-0.5 hidden h-9 w-auto opacity-85 lg:block"
      />
      <PineCornerSprig
        side="right"
        tone="light"
        className="absolute right-0 top-0.5 hidden h-9 w-auto opacity-85 lg:block"
      />
    </div>
  );
}

/** Compact Holiday Dispatch & Walvis Bay Pickup badge for the footer. */
export function ChristmasHolidayDispatchPill() {
  const live = useChristmasLive();
  const { market } = useLocale();
  if (!live) return null;
  const isFr = market === "eu";
  return (
    <Link
      href={CHRISTMAS_PATH}
      className="mt-3.5 inline-flex items-center gap-2 rounded-full border border-[#cde6c4] bg-[#f3fbf0] px-3 py-1.5 text-[11px] leading-snug text-[#163822] transition-colors hover:border-[#58b82c] hover:bg-[#eaf7e5]"
    >
      <Gift className="h-3.5 w-3.5 shrink-0 text-[#c41e3a]" strokeWidth={2} />
      <span>
        <strong className="font-bold">
          {isFr ? "Expédition Noël" : "Holiday Dispatch"}
        </strong>
        {" · "}
        {isFr
          ? "Retrait gratuit ou livraison rapide"
          : "Free Walvis Bay Hub Pickup & Namibia Delivery"}
      </span>
    </Link>
  );
}

/**
 * Full-width deep evergreen announcement strip rendered above the Layby strip on every storefront page.
 * Yields automatically if Black Friday is active or on checkout pages.
 */
export function ChristmasTopStrip() {
  const live = useChristmasLive();
  const pathname = usePathname();
  const { market } = useLocale();

  if (!live || isBlackFridayLive()) return null;
  if (pathname?.startsWith("/checkout") || pathname === CHRISTMAS_PATH) return null;

  const isFr = market === "eu";

  return (
    <div className="relative overflow-hidden bg-[#0f2d1e] text-white">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(420px_120px_at_15%_50%,rgba(231,190,91,0.14),transparent_70%),radial-gradient(420px_120px_at_85%_50%,rgba(196,30,58,0.22),transparent_70%)]"
      />
      <div className="relative flex h-9 items-center justify-center gap-1.5 overflow-hidden whitespace-nowrap px-2.5 text-[10.5px] sm:h-10 sm:gap-3 sm:px-3 sm:text-[12.5px]">
        <Sparkles className="h-3.5 w-3.5 flex-none text-[#e7be5b]" aria-hidden />
        <span className="font-extrabold uppercase tracking-[0.06em] text-[#f6e1a4] sm:tracking-[0.08em]">
          <span className="hidden sm:inline">{isFr ? "Noël chez RAPPI" : "Christmas at RAPPI"}</span>
          <span className="sm:hidden">{isFr ? "Noël RAPPI" : "Christmas Gifts"}</span>
        </span>
        <span className="hidden opacity-45 sm:inline" aria-hidden>
          ·
        </span>
        <span className="hidden text-white/90 sm:inline">
          {isFr
            ? "Idées cadeaux sport, retrait gratuit & livraison rapide"
            : "Gift picks, free Walvis Bay pickup & delivery across Namibia"}
        </span>
        <span className="text-white/90 sm:hidden">
          {isFr ? "Retrait gratuit" : "Free Walvis Bay pickup"}
        </span>
        <Link
          href={CHRISTMAS_PATH}
          className="ml-0.5 inline-flex shrink-0 items-center rounded-full bg-[#c41e3a] px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-[0.05em] text-white transition-colors hover:bg-[#dc2626] sm:px-3.5 sm:text-[11px] sm:tracking-[0.06em]"
        >
          <span className="hidden sm:inline">{isFr ? "Cadeaux →" : "Shop gifts →"}</span>
          <span className="sm:hidden">{isFr ? "Voir →" : "Shop →"}</span>
        </Link>
      </div>
    </div>
  );
}

/**
 * Homepage Christmas Gift Hub hero banner placed right above the 2×4 bento grid
 * (same clean slot geometry Black Friday used), showing real Joma catalog gift tiles.
 */
export function ChristmasHeroBanner({ tiles }: { tiles: ChristmasHeroTile[] }) {
  const live = useChristmasLive();
  const { market } = useLocale();
  if (!live || isBlackFridayLive()) return null;

  const isFr = market === "eu";
  const shown = tiles.slice(0, 4);

  return (
    <div className="xmas-banner-surface relative mb-2.5 overflow-hidden rounded-2xl border border-white/10 p-4 text-white shadow-[0_10px_30px_rgba(11,34,22,0.16)] sm:mb-3.5 sm:p-5 lg:px-7 lg:py-5">
      <PineCornerSprig
        side="right"
        tone="dark"
        className="absolute right-0 top-0 h-14 w-auto opacity-85 sm:h-16"
      />
      <ChristmasSnowWatermark className="absolute -bottom-5 left-[44%] hidden h-28 w-28 text-white/10 lg:block" />

      <div className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
        <div className="min-w-0 lg:max-w-md lg:flex-none">
          <p className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[0.18em] text-[#f6e1a4] sm:text-[11px]">
            <Gift className="h-3.5 w-3.5 text-[#c41e3a]" aria-hidden />
            {isFr ? "Boutique de Noël · Jusqu'au 26 déc." : "Festive Season · Until 26 Dec"}
          </p>
          <h2 className="mt-1 font-[family-name:var(--font-oswald)] text-[32px] font-bold uppercase leading-[0.94] tracking-tight sm:text-[40px] xl:text-[46px]">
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
          <p className="mt-1.5 text-xs leading-relaxed text-white/80 sm:text-sm">
            {isFr
              ? "Crampons, ballons, running & tenues · Livraison rapide"
              : "Boots, balls, running gear & team kits · Free Walvis Bay pickup"}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2 sm:mt-3.5 sm:gap-2.5">
            <Link
              href={CHRISTMAS_PATH}
              className="inline-flex min-h-9 items-center justify-center rounded-full bg-[#c41e3a] px-4 text-[11px] font-extrabold uppercase tracking-[0.06em] text-white transition-colors hover:bg-[#dc2626] sm:min-h-11 sm:px-6 sm:text-[13px] sm:tracking-[0.07em]"
            >
              <span className="hidden sm:inline">{isFr ? "Voir les cadeaux →" : "Shop Christmas Gifts →"}</span>
              <span className="sm:hidden">{isFr ? "Voir les cadeaux →" : "Shop gifts →"}</span>
            </Link>
            <Link
              href="#home-picks-title"
              className="inline-flex min-h-9 items-center justify-center rounded-full border border-white/25 bg-white/10 px-3.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-white/95 backdrop-blur-xs transition-colors hover:bg-white/20 sm:min-h-11 sm:px-4 sm:text-xs sm:tracking-[0.06em]"
            >
              {isFr ? "Nos sélections" : "Top picks ↓"}
            </Link>
          </div>
        </div>

        {shown.length > 0 ? (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-2.5 lg:flex lg:items-center lg:gap-3">
            {shown.map(({ product, tagEn, tagFr }, idx) => {
              const sources = listingCardCandidates(product);
              const src = sources[0] ?? "";
              const label = isFr ? tagFr : tagEn;
              return (
                <Link
                  key={product.code}
                  href={productPath(product.code)}
                  prefetch={false}
                  className={cn(
                    "group relative flex aspect-square items-center justify-center overflow-hidden rounded-xl bg-white p-2 shadow-sm transition-transform duration-200 hover:-translate-y-0.5 lg:h-[96px] lg:w-[96px] xl:h-[108px] xl:w-[108px]",
                    idx === 3 && "hidden sm:flex",
                  )}
                  title={productHeading(product)}
                >
                  <ProductImage
                    product={product}
                    src={src}
                    sources={sources}
                    alt={productImageAlt(product)}
                    className="h-[82%] w-[82%] object-contain transition-transform duration-300 group-hover:scale-105"
                    fallbackClassName="h-full w-full"
                    sizes="112px"
                    width={160}
                    height={160}
                    priority={idx < 3}
                  />
                  <span
                    className={cn(
                      "absolute left-1.5 top-1.5 rounded-full px-1.5 py-0.5 text-[8px] font-extrabold uppercase leading-none tracking-[0.04em] text-white shadow-xs sm:text-[9px]",
                      idx === 2 ? "bg-[#0f2d1e]" : "bg-[#c41e3a]",
                    )}
                  >
                    {label}
                  </span>
                </Link>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Crisp pill badge for product cards across every grid on the storefront. */
export function ChristmasCardBadge({ badge }: { badge: ChristmasBadge }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[9px] font-extrabold uppercase leading-none tracking-[0.08em] text-white shadow-xs sm:text-[10px]",
        badge.kind === "top" ? "bg-[#0f2d1e]" : "bg-[#c41e3a]",
      )}
    >
      {badge.label}
    </span>
  );
}

/**
 * Tasteful holiday gift & pickup callout displayed on EVERY Product Detail Page (`/product/[...code]`).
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
    <div className="mt-4 overflow-hidden rounded-xl border border-[#d6e8d4] bg-[#f6fbf5]">
      <div className="h-[3px] bg-gradient-to-r from-[#0f2d1e] via-[#c41e3a] to-[#e7be5b]" aria-hidden />
      <div className="flex items-start gap-3 px-4 py-3.5">
        <span className="mt-0.5 flex h-8 w-8 flex-none items-center justify-center rounded-full bg-[#0f2d1e] text-[#f6e1a4]">
          <Gift className="h-4 w-4" aria-hidden />
        </span>
        <div className="min-w-0 text-sm leading-relaxed">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-[#0f2d1e]">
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
          <p className="mt-0.5 text-xs leading-5 text-[#37513e] sm:text-[13px]">
            {isFr
              ? "Retrait gratuit ou livraison suivie. Échanges cadeaux faciles."
              : "Free pickup at our Walvis Bay hub, or tracked delivery across Namibia."}
            {" "}
            <Link
              href={CHRISTMAS_PATH}
              className="font-semibold text-[#c41e3a] underline underline-offset-2 hover:text-[#9f1239]"
            >
              {isFr ? "Voir la boutique de Noël →" : "Browse Christmas Gift Hub →"}
            </Link>
          </p>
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
        "flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#cde6c4] bg-[#f3fbf0] px-4 text-xs text-[#163822]",
        compact ? "py-2.5" : "py-3 sm:text-sm",
      )}
    >
      <div className="flex items-center gap-2.5">
        <Truck className="h-4 w-4 flex-none text-[#c41e3a]" aria-hidden />
        <span>
          <strong className="font-bold">
            {isFr ? "Commandes de Noël" : "Holiday Dispatch"}
          </strong>
          {" · "}
          {isFr
            ? "Retrait gratuit au hub ou livraison rapide."
            : "Free Walvis Bay hub pickup or Namibia-wide delivery in time for the holidays."}
        </span>
      </div>
      <Link
        href={CHRISTMAS_PATH}
        className="font-bold text-[#c41e3a] underline underline-offset-2 hover:text-[#9f1239]"
      >
        {isFr ? "Ajouter un cadeau →" : "Add another gift →"}
      </Link>
    </div>
  );
}

/** Subtle thin festive holiday indicator shown inside shared PageHeaders across all catalog/info pages. */
export function ChristmasPageBannerStrip() {
  const live = useChristmasLive();
  const pathname = usePathname();
  const { market } = useLocale();
  if (!live || pathname === CHRISTMAS_PATH) return null;
  const isFr = market === "eu";

  return (
    <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-[#d6e8d4] bg-[#f6fbf5] px-3 py-1 text-[11px] font-semibold text-[#163822]">
      <Gift className="h-3.5 w-3.5 text-[#c41e3a]" aria-hidden />
      <span>{isFr ? "Sélection Noël disponible" : "Christmas gifting live"}</span>
      <span className="text-black/25" aria-hidden>·</span>
      <Link
        href={CHRISTMAS_PATH}
        className="font-bold text-[#c41e3a] hover:underline"
      >
        {isFr ? "Idées cadeaux →" : "Gift Hub →"}
      </Link>
    </div>
  );
}
