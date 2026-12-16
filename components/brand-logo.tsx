"use client";

import Image from "next/image";
import { useChristmasLive } from "@/components/christmas-decor";
import { cn } from "@/lib/utils";

const SRC = {
  lockup: { src: "/brand/logo-dark.webp", width: 800, height: 506 },
  mark: { src: "/brand/rappi-mark-dark.png", width: 512, height: 512 },
  banner: { src: "/brand/rappi-banner.png", width: 1024, height: 640 },
} as const;

export function BrandLogo({
  variant = "lockup",
  className,
  priority = false,
  festive,
}: {
  variant?: keyof typeof SRC;
  className?: string;
  priority?: boolean;
  /** Defaults to true for storefront lockups during Christmas season. */
  festive?: boolean;
}) {
  const christmas = useChristmasLive();
  const useHolidayLogo = (festive ?? variant === "lockup") && christmas;

  if (useHolidayLogo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src="/christmas/logo-christmas.webp"
        alt="RAPPI SPORTS HUB"
        width={786}
        height={604}
        fetchPriority={priority ? "high" : undefined}
        decoding="async"
        className={cn("brand-logo max-w-none object-contain", className)}
        style={{ width: "auto" }}
      />
    );
  }

  const img = SRC[variant];
  return (
    <Image
      src={img.src}
      alt="RAPPI SPORTS HUB"
      width={img.width}
      height={img.height}
      className={cn("brand-logo max-w-none object-contain", className)}
      style={variant === "mark" ? undefined : { width: "auto" }}
      sizes="128px"
      priority={priority}
      fetchPriority={priority ? "high" : undefined}
    />
  );
}
