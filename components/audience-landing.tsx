"use client";

import Image from "next/image";
import Link from "next/link";
import { productImageLoader, usesProductImageLoader } from "@/lib/product-image-loader";
import { cn } from "@/lib/utils";
import { useChristmasLive } from "@/components/christmas-decor";
import { useLocale } from "@/components/locale-provider";

export type AudienceLandingTile = {
  label: string;
  /** i18n key resolving the label at render (falls back to label). */
  labelKey?: string;
  href: string;
  /** Empty string = solid gray placeholder (Joma-style missing asset). */
  imageSrc: string;
  /** Optional strip overlaid on the image. */
  banner?: string;
  /** i18n key resolving the banner at render (falls back to banner). */
  bannerKey?: string;
  bannerTone?: "green" | "magenta" | "red";
  /** Outlet graphic tiles: orange category or red price card. */
  outletKind?: "photo" | "category" | "price";
  /** Text on the colored bar for outlet graphic tiles. */
  barLabel?: string;
  /** i18n key resolving the bar label at render (falls back to barLabel). */
  barLabelKey?: string;
};

/** Joma B2B dense subcategory grid: portrait plate + white uppercase label bar. */
export function AudienceLandingGrid({
  tiles,
  className,
  variant = "audience",
}: {
  tiles: AudienceLandingTile[];
  className?: string;
  /**
   * `audience` = dense Man/Woman apparel grid (7-col);
   * `footwear` = 4 equal square shoe tiles with object-contain;
   * `kits` = 3 equal Official Kits portrait tiles;
   * `kids` = 4 equal Children portrait cards;
   * `outlet` = photo + orange/red graphic OUTLET cards.
   */
  variant?: "audience" | "footwear" | "kits" | "kids" | "outlet";
}) {
  const { t, market } = useLocale();
  const christmasLive = useChristmasLive();
  const isFootwear = variant === "footwear";
  const isKits = variant === "kits";
  const isKids = variant === "kids";
  const isOutlet = variant === "outlet";
  const isDense = !isFootwear && !isKits && !isKids;

  return (
    <div
      className={cn(
        isKits
          ? "grid grid-cols-1 gap-5 sm:grid-cols-3 sm:gap-4 md:gap-6"
          : isKids || isFootwear
            ? "grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-5"
            : "joma-folder-grid grid grid-cols-2 gap-0.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7",
        className,
      )}
    >
      {tiles.map((tile, index) => {
        const outletKind = tile.outletKind ?? (isOutlet ? "photo" : undefined);
        const isGraphic = outletKind === "category" || outletKind === "price";
        const label = tile.labelKey ? t(tile.labelKey) : tile.label;
        const banner = tile.bannerKey ? t(tile.bannerKey) : tile.banner;
        const barLabel = tile.barLabelKey ? t(tile.barLabelKey) : (tile.barLabel ?? label);
        const bannerBg =
          tile.bannerTone === "green"
            ? "bg-[#7cb342]"
            : tile.bannerTone === "magenta"
              ? "bg-[#e4004b]"
              : "bg-[#e4004b]";

        return (
          <Link prefetch={false}
            key={`${tile.label}-${tile.href}-${index}`}
            href={tile.href}
            className={cn(
              "group relative flex flex-col bg-white",
              isDense &&
                "outline-solid outline-1 outline-transparent -outline-offset-1 transition-[outline-color] duration-150 hover:outline-accent focus-visible:outline-accent",
              !isDense &&
                "border border-transparent p-0.5 transition-colors hover:border-[var(--border-strong)]",
              (isKids || isKits) && "hover:border-transparent",
            )}
          >
            <div
              className={cn(
                "relative overflow-hidden",
                /* Footwear hub stays square; catalog folders (HubTile) use portrait 3/4 */
                isFootwear ? "aspect-square bg-[#eceff1]" : "aspect-[3/4] bg-[#eceff1]",
                isKids && "rounded-[18px]",
                outletKind === "category" && "bg-[#f18a1f]",
                outletKind === "price" && "bg-[#e85a4f]",
              )}
            >
              {isGraphic ? (
                <div className="absolute inset-0 flex items-center justify-center px-3">
                  <span className="text-center text-xs font-black uppercase leading-snug tracking-[0.06em] text-white sm:text-sm">
                    {barLabel}
                  </span>
                </div>
              ) : tile.imageSrc ? (
                <Image
                  src={tile.imageSrc}
                  alt={label}
                  fill
                  sizes={
                    isKits
                      ? "(max-width: 640px) 100vw, 33vw"
                      : isKids || isFootwear
                        ? "(max-width: 768px) 50vw, 25vw"
                        : "(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 240px"
                  }
                  priority={index < 4}
                  loader={usesProductImageLoader(tile.imageSrc) ? productImageLoader : undefined}
                  className={cn(
                    "transition-transform duration-500 ease-out group-hover:scale-[1.04] motion-reduce:transition-none motion-reduce:group-hover:scale-100",
                    isFootwear
                      ? "object-contain object-center p-5 sm:p-6"
                      : "min-h-full min-w-full max-w-none object-cover object-center",
                  )}
                />
              ) : null}
              {banner && !isGraphic ? (
                <div
                  className={cn(
                    "absolute inset-x-0 bottom-0 px-2 py-1.5 text-center text-[10px] font-bold uppercase tracking-[0.06em] text-white sm:py-2 sm:text-xs",
                    bannerBg,
                  )}
                >
                  {banner}
                </div>
              ) : christmasLive && !isGraphic && (isKids || isFootwear) && index < 2 ? (
                <span className="absolute left-2 top-2 z-10 rounded-full bg-[#c41e3a] px-2 py-0.5 text-[9px] font-extrabold uppercase leading-none tracking-[0.08em] text-white shadow-xs">
                  {market === "eu" ? "Cadeau" : "Gift pick"}
                </span>
              ) : null}
            </div>
            {isGraphic ? null : (
              <div
                className={cn(
                  "flex items-center justify-center bg-white px-1.5",
                  isDense
                    ? "min-h-9 border-t border-[#e8eaed] py-2 sm:min-h-10"
                    : "mt-2 min-h-0 py-0",
                  isKids && "mt-2 border-0",
                )}
              >
                <p
                  className={cn(
                    "text-center font-bold uppercase leading-snug tracking-[0.04em] text-[#1a1a2e]",
                    isKits
                      ? "text-xs sm:text-sm"
                      : isKids
                        ? "text-[11px] sm:text-xs"
                        : "text-[10px] sm:text-[11px]",
                  )}
                >
                  {label}
                </p>
              </div>
            )}
          </Link>
        );
      })}
    </div>
  );
}
