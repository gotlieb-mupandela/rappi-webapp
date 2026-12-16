"use client";

import Link from "next/link";
import { Gift, MapPin, ShieldCheck, Truck } from "lucide-react";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { ChristmasSnowWatermark, PineCornerSprig } from "@/components/christmas-decor";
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

const QUICK_DEPARTMENTS = [
  { href: "/shop/kids", labelEn: "Kids", labelFr: "Enfants" },
  { href: "/shop/shoes", labelEn: "Footwear", labelFr: "Chaussures" },
  { href: "/shop/men", labelEn: "Men", labelFr: "Hommes" },
  { href: "/shop/women", labelEn: "Women", labelFr: "Femmes" },
  { href: "/shop/balls-bags", labelEn: "Bags & Balls", labelFr: "Sacs & ballons" },
  { href: "/teamwear", labelEn: "Teamwear", labelFr: "Teamwear" },
] as const;

export function ChristmasHubView({
  activeFilter,
  products,
}: {
  activeFilter: ChristmasFilterId;
  products: Product[];
}) {
  const { t, market } = useLocale();
  const isFr = market === "eu";
  const currentFilter = CHRISTMAS_FILTERS.find((f) => f.id === activeFilter) ?? CHRISTMAS_FILTERS[0];

  return (
    <div className="bg-white">
      <div className="page-shell pt-4 sm:pt-6">
        <Breadcrumbs
          items={[
            { href: "/", key: "common.home" },
            { label: isFr ? "Boutique de Noël" : "Christmas Gift Hub" },
          ]}
        />

        <section className="xmas-banner-surface relative mt-4 overflow-hidden rounded-2xl border border-white/10 p-6 text-white shadow-[0_14px_36px_rgba(11,34,22,0.16)] sm:p-8 lg:p-10">
          <PineCornerSprig
            side="left"
            tone="dark"
            className="absolute left-0 top-0 h-16 w-auto opacity-90 sm:h-20"
          />
          <PineCornerSprig
            side="right"
            tone="dark"
            className="absolute right-0 top-0 h-16 w-auto opacity-90 sm:h-20"
          />
          <ChristmasSnowWatermark className="absolute -bottom-6 right-8 hidden h-36 w-36 text-white/10 md:block" />

          <div className="relative z-10 max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#c41e3a] px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.16em] text-white sm:text-[11px]">
              <Gift className="h-3.5 w-3.5" aria-hidden />
              {isFr ? "Noël 2026 · RAPPI Sports Hub" : "Christmas 2026 · RAPPI Sports Hub"}
            </span>
            <h1 className="mt-3 font-[family-name:var(--font-oswald)] text-4xl font-bold uppercase leading-[0.94] tracking-tight sm:text-5xl lg:text-6xl">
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
            <p className="mt-3 max-w-xl text-sm leading-6 text-white/85 sm:text-base">
              {isFr
                ? "Crampons, ballons, chaussures de course, maillots de bain et sacs en stock. Prix TVA incluse."
                : "In-stock football boots, match balls, running shoes, swimwear, kids' gear and sports bags. Prices include VAT."}
            </p>

            <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs font-medium text-[#f6e1a4]">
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

        {/* Filter pills */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
          <nav aria-label="Christmas gift filters" className="flex flex-wrap items-center gap-2">
            {CHRISTMAS_FILTERS.map((filter) => {
              const active = filter.id === activeFilter;
              const href =
                filter.id === "all" ? CHRISTMAS_PATH : `${CHRISTMAS_PATH}?filter=${filter.id}`;
              return (
                <Link
                  key={filter.id}
                  href={href}
                  prefetch={false}
                  className={cn(
                    "inline-flex min-h-10 items-center rounded-full border px-4 text-xs font-semibold transition-colors",
                    active
                      ? "border-[#c41e3a] bg-[#c41e3a] text-white shadow-xs"
                      : "border-black/15 bg-white text-[var(--text)] hover:border-[#0f2d1e] hover:bg-[#f3fbf0]",
                  )}
                >
                  {christmasFilterLabel(filter, market)}
                </Link>
              );
            })}
          </nav>
          <p className="text-xs font-medium uppercase tracking-[0.08em] text-[var(--muted)]">
            {christmasFilterLabel(currentFilter, market)} · {products.length}
          </p>
        </div>

        {/* Product grid */}
        <div className="mt-6 grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-3 lg:grid-cols-4 sm:gap-x-4">
          {products.map((product) => (
            <ProductCard key={product.code} product={product} />
          ))}
        </div>

        {/* Shop more departments */}
        <section className="mt-14 border-t border-[var(--border)] py-10">
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#c41e3a]">
            {isFr ? "Continuer à explorer" : "Explore all departments"}
          </p>
          <h2 className="mt-1 font-[family-name:var(--font-oswald)] text-2xl font-bold uppercase text-ink sm:text-3xl">
            {isFr ? "Tout le catalogue pour Noël" : "Shop the full catalog for Christmas"}
          </h2>
          <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
            {QUICK_DEPARTMENTS.map((dept) => (
              <Link
                key={dept.href}
                href={dept.href}
                className="flex min-h-12 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-4 text-xs font-bold uppercase tracking-[0.08em] text-ink transition-colors hover:border-[#0f2d1e] hover:bg-[#f3fbf0] hover:text-[#0f2d1e]"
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
