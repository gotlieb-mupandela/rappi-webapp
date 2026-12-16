"use client";

import Image from "next/image";
import { SantaHatOverlay, useChristmasLive } from "@/components/christmas-decor";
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
  const showHat = (festive ?? variant === "lockup") && christmas;
  const img = SRC[variant];

  if (!showHat) {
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

  return (
    <span className={cn("relative inline-flex shrink-0 items-center", className)}>
      <Image
        src={img.src}
        alt="RAPPI SPORTS HUB"
        width={img.width}
        height={img.height}
        className="brand-logo h-full w-auto max-w-none object-contain"
        style={{ width: "auto" }}
        sizes="128px"
        priority={priority}
        fetchPriority={priority ? "high" : undefined}
      />
      <SantaHatOverlay />
    </span>
  );
}
