"use client";

import Image from "next/image";
import Link from "next/link";
import { ProductImage } from "@/components/product-image";
import { useT } from "@/components/locale-provider";
import { productImageAlt } from "@/lib/copy";
import { audienceName, groupName, hubName, subName } from "@/lib/i18n/labels";
import { tileImageCandidates, tileImageUrl } from "@/lib/media";
import { productImageLoader, usesProductImageLoader } from "@/lib/product-image-loader";
import type { Product } from "@/lib/types";
import { cn } from "@/lib/utils";
import { retailLabel } from "@/lib/retail-label";

/** `fill` only means the image covers its tile. Sizes follow the tile span. */
function tileImageSizes(size: "large" | "medium" | "small", folder: boolean) {
  if (folder || size === "small") {
    return "(max-width: 640px) 50vw, (max-width: 1024px) 25vw, 240px";
  }
  if (size === "large") {
    return "(max-width: 767px) calc(100vw - 2rem), min(50vw, 800px)";
  }
  return "(max-width: 767px) calc(50vw - 12px), min(25vw, 420px)";
}

function CoverImage({
  src,
  alt,
  className,
  priority,
  sizes,
}: {
  src: string;
  alt: string;
  className: string;
  priority: boolean;
  sizes: string;
}) {
  return (
    <Image
      src={src}
      alt={alt}
      fill
      sizes={sizes}
      priority={priority}
      fetchPriority={priority ? "high" : undefined}
      className={className}
      loader={usesProductImageLoader(src) ? productImageLoader : undefined}
    />
  );
}

export function HubTile({
  slug,
  name,
  nameHub,
  nameAudience,
  nameSubcategory,
  nameGroup,
  nameKey,
  subtitle,
  count,
  href,
  compact = false,
  product,
  imageSrc,
  banner,
  bannerKey,
  shape = "portrait",
  fill = false,
  /** Cover crops to fill (product tiles). Contain keeps full lifestyle subjects visible. */
  imageFit = "cover",
  /** Tailwind object-* position utility, e.g. object-left, object-[center_30%]. */
  imagePosition = "object-center",
  size = "medium",
  /** Dark = white label on dark gradient; light = navy label for bright imagery. */
  tone = "dark",
  labelPosition = "bottom",
  showLabel = true,
  priority = false,
  /** Joma catalog folder: label under image + hover border. Bento stays default. */
  variant = "bento",
  /** Small rounded crimson pill badge at top-left (e.g. seasonal GIFT PICK). */
  pillBadge,
  /** Subtle warm gold corner ribbon accent on festive hero tiles. */
  festiveRibbon = false,
  className,
}: {
  slug: string;
  name?: string;
  nameHub?: string;
  nameAudience?: string;
  nameSubcategory?: string;
  nameGroup?: { kind: "shoes" | "kids" | "rugby" | "brama" | "footwear" | "apparel"; key: string };
  nameKey?: string;
  subtitle?: string;
  count?: number;
  href?: string;
  compact?: boolean;
  product?: Product;
  /** Optional local/override cover (e.g. audience lifestyle photos). */
  imageSrc?: string;
  banner?: string;
  bannerKey?: string;
  shape?: "portrait" | "square";
  fill?: boolean;
  imageFit?: "cover" | "contain";
  imagePosition?: string;
  size?: "large" | "medium" | "small";
  tone?: "dark" | "light";
  labelPosition?: "bottom" | "center";
  showLabel?: boolean;
  priority?: boolean;
  variant?: "bento" | "folder";
  pillBadge?: string;
  festiveRibbon?: boolean;
  className?: string;
}) {
  const n = count ?? 0;
  const to = href ?? `/category/${slug}`;
  const t = useT();
  const label = nameKey
    ? t(nameKey)
    : nameAudience
      ? audienceName(nameAudience, t)
      : nameSubcategory
        ? subName(nameSubcategory, t)
        : nameHub
          ? hubName(nameHub, t)
          : nameGroup
            ? (() => {
                const g = groupName(nameGroup.kind, nameGroup.key, t);
                return g !== nameGroup.key ? g : (name ?? nameGroup.key);
              })()
            : (name ?? slug);
  const contain = imageFit === "contain";
  const productSrc = product ? tileImageUrl(product) : "";
  const productSources = product ? tileImageCandidates(product) : [];
  const coverSrc = imageSrc || productSrc || "";
  const useProductPhoto = Boolean(product && coverSrc && !imageSrc);
  const hasCover = Boolean(coverSrc);
  const light = tone === "light";
  const folder = variant === "folder";

  const imageSizes = tileImageSizes(size, folder);

  const imageClassName = cn(
    "bento-tile__media absolute inset-0 h-full w-full min-h-full min-w-full max-w-none motion-reduce:transition-none",
    contain ? "object-contain" : "object-cover",
    imagePosition,
  );

  const sizeClass =
    fill || size === "large"
      ? "h-full min-h-0"
      : size === "small"
        ? "aspect-square min-h-0"
        : shape === "square" || compact
          ? "aspect-square"
          : "aspect-[3/4]";

  if (folder) {
    return (
      <Link prefetch={false}
        href={to}
        className={cn(
          "joma-folder group relative block w-full bg-white",
          "outline-solid outline-1 outline-transparent -outline-offset-1",
          "transition-[outline-color] duration-150",
          "hover:outline-accent focus-visible:outline-accent",
          className,
        )}
      >
        <div
          className={cn("relative overflow-hidden bg-[#eceff1]", sizeClass)}
          style={
            hasCover
              ? undefined
              : {
                  backgroundImage:
                    "linear-gradient(160deg, var(--visual-from) 0%, var(--tile-mid) 58%, var(--tile-end) 100%)",
                }
          }
        >
          {useProductPhoto && product ? (
            <ProductImage
              product={product}
              src={coverSrc}
              alt={productImageAlt(product)}
              priority={priority}
              sizes={imageSizes}
              className={imageClassName}
              fallbackClassName="absolute inset-0 h-full w-full"
            />
          ) : imageSrc ? (
            <CoverImage
              src={imageSrc}
              alt={label}
              className={imageClassName}
              priority={priority}
              sizes={imageSizes}
            />
          ) : (
            <div className="absolute inset-0 bg-[var(--surface-2)]" />
          )}
          {banner || bannerKey ? (
            <div className="absolute inset-x-0 top-0 bg-[var(--danger)] py-1 text-center text-[9px] font-bold uppercase tracking-[0.14em] text-white">
              {bannerKey ? t(bannerKey) : banner}
            </div>
          ) : null}
        </div>
        {showLabel ? (
          <div className="flex min-h-9 items-center justify-center border-t border-[#e8eaed] bg-white px-1.5 py-2 sm:min-h-10">
            <p className="text-center text-[10px] font-bold uppercase leading-snug tracking-[0.04em] text-[#1a1a2e] sm:text-[11px]">
              {retailLabel(label)}
            </p>
          </div>
        ) : null}
      </Link>
    );
  }

  return (
    <Link prefetch={false} href={to} className={cn("bento-tile group block h-full min-h-0", className)}>
      <div
        className={cn(
          "media-frame relative h-full overflow-hidden rounded-[1rem] sm:rounded-[1.15rem]",
          sizeClass,
        )}
        style={
          hasCover
            ? contain
              ? { backgroundColor: "#e8eaed" }
              : { backgroundColor: "#1a1c1e" }
            : {
                backgroundImage:
                  "linear-gradient(160deg, var(--visual-from) 0%, var(--tile-mid) 58%, var(--tile-end) 100%)",
              }
        }
      >
        {useProductPhoto && product ? (
          <ProductImage
            product={product}
            src={coverSrc}
            sources={productSources}
            alt={productImageAlt(product)}
            priority={priority}
            fill
            sizes={imageSizes}
            className={imageClassName}
            fallbackClassName="absolute inset-0 h-full w-full"
          />
        ) : imageSrc ? (
          <CoverImage
            src={imageSrc}
            alt={label}
            className={imageClassName}
            priority={priority}
            sizes={imageSizes}
          />
        ) : (
          <div className="absolute inset-0 bg-[var(--surface-2)]" />
        )}
        {light ? (
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-white/55 via-white/10 to-transparent" />
        ) : contain ? (
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/25 via-transparent to-transparent" />
        ) : (
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-transparent" />
        )}
        {banner || bannerKey ? (
          <div className="absolute inset-x-3 top-3 rounded-full bg-[var(--danger)] py-1 text-center text-[10px] font-bold uppercase tracking-[0.18em] text-white">
            {bannerKey ? t(bannerKey) : banner}
          </div>
        ) : null}
        {pillBadge ? (
          <span className="absolute left-3 top-3 z-10 inline-flex items-center rounded-full bg-[#c41e3a] px-2.5 py-1 text-[10px] font-extrabold uppercase leading-none tracking-[0.08em] text-white shadow-sm">
            {pillBadge}
          </span>
        ) : null}
        {festiveRibbon ? (
          <svg
            viewBox="0 0 56 56"
            aria-hidden
            className="pointer-events-none absolute right-0 top-0 z-10 h-11 w-11 select-none drop-shadow-[0_2px_4px_rgba(0,0,0,0.3)] sm:h-12 sm:w-12"
          >
            <path d="M16 0 L56 40 L56 50 L6 0 Z" fill="rgba(231,190,91,0.9)" />
            <path d="M22 0 L56 34 L56 38 L18 0 Z" fill="#fef3c7" opacity="0.6" />
          </svg>
        ) : null}
        {showLabel ? (
          <div
            className={cn(
              "absolute inset-x-0 p-4 sm:p-5",
              labelPosition === "center" ? "bottom-0 top-0 flex flex-col justify-center" : "bottom-0",
            )}
          >
            {n > 0 ? (
              <p
                className={cn(
                  "text-[10px] font-medium uppercase tracking-[0.2em]",
                  light ? "text-[var(--muted)]" : "text-white/75",
                )}
              >
                {t.plural("count.pieces", n)}
              </p>
            ) : null}
            <p
              className={cn(
                "mt-0.5 font-[family-name:var(--font-oswald)] font-bold uppercase tracking-wide",
                light ? "text-[var(--text-secondary)]" : "text-white",
                size === "large" || fill
                  ? "text-lg sm:text-xl lg:text-2xl xl:text-[1.65rem]"
                  : "text-sm sm:text-base lg:text-lg",
              )}
            >
              {retailLabel(label)}
            </p>
            {subtitle ? (
              <p
                className={cn(
                  "mt-1 text-xs font-medium leading-snug sm:text-sm",
                  light ? "text-[var(--muted)]" : "text-white/90",
                )}
              >
                {subtitle}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </Link>
  );
}
