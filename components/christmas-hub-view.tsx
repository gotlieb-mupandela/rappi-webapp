"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { Gift, MapPin, ShieldCheck, Truck } from "lucide-react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { ChristmasBannerPhoto } from "@/components/christmas-decor";
import { ProductCard } from "@/components/product-card";
import { useLocale } from "@/components/locale-provider";
import {
  CHRISTMAS_FILTERS,
  CHRISTMAS_PATH,
  christmasFilterLabel,
  type ChristmasFilterId,
} from "@/lib/christmas";
import type { Product } from "@/lib/types";
import { cn } from "@/lib/utils";

const VALID_FILTERS = new Set<string>(CHRISTMAS_FILTERS.map((f) => f.id));

const QUICK_DEPARTMENTS = [
  { href: "/shop/kids", labelEn: "Kids", labelFr: "Enfants" },
  { href: "/shop/shoes", labelEn: "Footwear", labelFr: "Chaussures" },
  { href: "/shop/men", labelEn: "Men", labelFr: "Hommes" },
  { href: "/shop/women", labelEn: "Women", labelFr: "Femmes" },
  { href: "/shop/balls-bags", labelEn: "Bags & Balls", labelFr: "Sacs & ballons" },
  { href: "/teamwear", labelEn: "Teamwear", labelFr: "Teamwear" },
] as const;

function FilterQuerySync({
  onUrlFilter,
}: {
  onUrlFilter: (filter: ChristmasFilterId) => void;
}) {
  const searchParams = useSearchParams();
  const rawQuery = (searchParams.get("filter") ?? "").toLowerCase();
  const parsed: ChristmasFilterId = VALID_FILTERS.has(rawQuery)
    ? (rawQuery as ChristmasFilterId)
    : "all";

  useEffect(() => {
    onUrlFilter(parsed);
  }, [parsed, onUrlFilter]);

  return null;
}

export function ChristmasHubView({
  products,
  buckets,
}: {
  products: Product[];
  buckets: Record<ChristmasFilterId, string[]>;
}) {
  const { t, market } = useLocale();
  const [activeFilter, setActiveFilter] = useState<ChristmasFilterId>("all");

  const isFr = market === "eu";
  const currentFilter = CHRISTMAS_FILTERS.find((f) => f.id === activeFilter) ?? CHRISTMAS_FILTERS[0];

  const byCode = useMemo(() => new Map(products.map((p) => [p.code, p])), [products]);
  const visible = useMemo(
    () =>
      (buckets[activeFilter] ?? buckets.all ?? [])
        .map((code) => byCode.get(code))
        .filter((p): p is Product => Boolean(p)),
    [activeFilter, buckets, byCode],
  );

  function pickFilter(id: ChristmasFilterId) {
    setActiveFilter(id);
    if (typeof window !== "undefined") {
      const nextUrl = id === "all" ? CHRISTMAS_PATH : `${CHRISTMAS_PATH}?filter=${id}`;
      window.history.replaceState(null, "", nextUrl);
    }
  }

  return (
    <div className="bg-white">
      <Suspense fallback={null}>
        <FilterQuerySync onUrlFilter={setActiveFilter} />
      </Suspense>
      <div className="page-shell pt-3 sm:pt-6">
        <Breadcrumbs
          items={[
            { href: "/", key: "common.home" },
            { label: isFr ? "Boutique de Noël" : "Christmas Gift Hub" },
          ]}
        />

        <section className="xmas-banner-surface relative mt-3 overflow-hidden rounded-2xl border border-[#0b2216]/15 p-5 text-white shadow-[0_14px_36px_rgba(8,26,16,0.16)] sm:mt-4 sm:p-8 lg:p-10">
          <ChristmasBannerPhoto scrim="left" />

          <div className="relative z-10 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#b91c1c] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-white sm:text-[11px]">
              <Gift className="h-3.5 w-3.5" aria-hidden />
              {isFr ? "Noël 2026 · RAPPI Sports Hub" : "Christmas 2026 · RAPPI Sports Hub"}
            </span>
            <h1 className="mt-2.5 font-[family-name:var(--font-oswald)] text-3xl font-bold uppercase leading-[0.94] tracking-tight sm:mt-3 sm:text-5xl lg:text-6xl">
              {isFr ? (
                <>
                  Des cadeaux qui <span className="text-[#e7be5b]">serviront vraiment</span>
                </>
              ) : (
                <>
                  Gifts they will <span className="text-[#e7be5b]">actually use</span>
                </>
              )}
            </h1>
            <p className="mt-2.5 max-w-xl text-xs leading-5 text-white/85 sm:mt-3 sm:text-base sm:leading-6">
              {isFr
                ? "Crampons, ballons, chaussures de course, maillots de bain et sacs en stock. Prix TVA incluse."
                : "In-stock football boots, match balls, running shoes, swimwear, kids' gear and sports bags. Prices include VAT."}
            </p>

            <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] font-medium text-[#f6e1a4] sm:mt-5 sm:gap-x-5 sm:text-xs">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-[#58b82c]" aria-hidden />
                {isFr ? "Retrait gratuit au hub" : "Free Walvis Bay hub pickup"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Truck className="h-3.5 w-3.5 text-[#58b82c]" aria-hidden />
                {isFr ? "Livraison rapide suivie" : "Delivery anywhere in Namibia"}
              </span>
              {!isFr ? (
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#58b82c]" aria-hidden />
                  Layby from N$500
                </span>
              ) : null}
            </div>
          </div>
        </section>

        {/* Single-row swipeable filter pills on mobile, wrapping cleanly on desktop */}
        <div className="mt-5 flex flex-col gap-2.5 border-b border-[var(--border)] pb-3.5 sm:mt-6 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:pb-4">
          <div
            role="tablist"
            aria-label="Christmas gift filters"
            className="no-scrollbar -mx-4 flex flex-nowrap items-center gap-2 overflow-x-auto px-4 pb-0.5 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
          >
            {CHRISTMAS_FILTERS.map((filter) => {
              const active = filter.id === activeFilter;
              return (
                <button
                  key={filter.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => pickFilter(filter.id)}
                  className={cn(
                    "inline-flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-full border px-3.5 text-xs font-semibold transition-colors sm:min-h-10 sm:px-4",
                    active
                      ? "border-[#b91c1c] bg-[#b91c1c] text-white shadow-xs"
                      : "border-black/15 bg-white text-[var(--text)] hover:border-[#0f2d1e] hover:bg-[#f3fbf0]",
                  )}
                >
                  {christmasFilterLabel(filter, market)}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-[var(--muted)] sm:text-xs">
            {christmasFilterLabel(currentFilter, market)} · {visible.length}
          </p>
        </div>

        {/* Product grid */}
        <div className="mt-5 grid grid-cols-2 gap-x-3 gap-y-6 sm:mt-6 sm:grid-cols-3 sm:gap-x-4 sm:gap-y-7 lg:grid-cols-4">
          {visible.map((product) => (
            <ProductCard key={product.code} product={product} />
          ))}
        </div>

        {/* Shop more departments */}
        <section className="mt-12 border-t border-[var(--border)] py-8 sm:mt-14 sm:py-10">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#b91c1c]">
            {isFr ? "Continuer à explorer" : "Explore all departments"}
          </p>
          <h2 className="mt-1 font-[family-name:var(--font-oswald)] text-2xl font-bold uppercase text-ink sm:text-3xl">
            {isFr ? "Tout le catalogue pour Noël" : "Shop the full catalog for Christmas"}
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:mt-5 sm:grid-cols-3 sm:gap-2.5 lg:grid-cols-6">
            {QUICK_DEPARTMENTS.map((dept) => (
              <Link
                key={dept.href}
                href={dept.href}
                className="flex min-h-11 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-4 text-xs font-bold uppercase tracking-[0.08em] text-ink transition-colors hover:border-[#0f2d1e] hover:bg-[#f3fbf0] hover:text-[#0f2d1e] sm:min-h-12"
              >
                {isFr ? dept.labelFr : dept.labelEn}
              </Link>
            ))}
          </div>
          <p className="mt-6 text-xs text-[var(--muted)]">
            {market === "eu" ? t("product.pricedEur") : t("product.pricedNad")}
          </p>
        </section>
      </div>
    </div>
  );
}
