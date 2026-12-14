"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Package } from "lucide-react";
import { productImageLoader, usesProductImageLoader } from "@/lib/product-image-loader";
import { cn } from "@/lib/utils";

/** Order lines only store the product code, so look the photo up once per code per page load. */
const lookups = new Map<string, Promise<string | null>>();

function lookupImage(code: string) {
  let found = lookups.get(code);
  if (!found) {
    found = fetch(`/api/products/${encodeURIComponent(code)}`)
      .then((res) => (res.ok ? (res.json() as Promise<{ cardImage?: string | null; imageUrl?: string }>) : null))
      .then((p) => p?.cardImage || p?.imageUrl || null)
      .catch(() => null);
    lookups.set(code, found);
  }
  return found;
}

/** Product photo for an order line. Falls back to a quiet plate with a package icon. */
export function OrderThumb({
  code,
  src: knownSrc,
  alt,
  sizes = "120px",
  className,
}: {
  code: string | undefined;
  /** Photo already known on the server; skips the lookup (also works for sold-out items). */
  src?: string | null;
  alt: string;
  sizes?: string;
  className?: string;
}) {
  const [state, setState] = useState<{ code: string; src: string | null } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    if (!code || knownSrc) return;
    let live = true;
    void lookupImage(code).then((src) => {
      if (live) setState({ code, src });
    });
    return () => {
      live = false;
    };
  }, [code, knownSrc]);

  const src = knownSrc || (state && state.code === code ? state.src : null);
  const usable = src && failed !== src;

  return (
    <div className={cn("relative overflow-hidden bg-[#eceeea]", className)}>
      {usable ? (
        <Image
          src={src}
          alt={alt}
          fill
          sizes={sizes}
          quality={70}
          className="object-cover object-[center_12%]"
          loader={usesProductImageLoader(src) ? productImageLoader : undefined}
          onError={() => setFailed(src)}
        />
      ) : (
        <span className="absolute inset-0 grid place-items-center text-[#a4a9a3]" aria-hidden>
          <Package className="h-1/3 w-1/3" strokeWidth={1.5} />
        </span>
      )}
    </div>
  );
}
