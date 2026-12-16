"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Gift } from "lucide-react";
import {
  ChristmasBannerPhoto,
  useChristmasLive,
} from "@/components/christmas-decor";
import { ProductCard } from "@/components/product-card";
import { useLocale } from "@/components/locale-provider";
import {
  CHRISTMAS_FILTERS,
  CHRISTMAS_PATH,
  christmasFilterLabel,
  matchesChristmasFilter,
  type ChristmasFilterId,
} from "@/lib/christmas";
import type { HomeSeason } from "@/lib/home-picks";
import type { Product } from "@/lib/types";
import { cn } from "@/lib/utils";

const HOME_FILTER_IDS: readonly ChristmasFilterId[] = [
  "all",
  "under-500",
  "kids",
  "football",
  "running",
  "swimwear",
];

export function HomePicks({ season, products }: { season: HomeSeason; products: Product[] }) {
  const { t, market } = useLocale();
  const christmasLive = useChristmasLive();
  const isChristmas = season.id === "christmas" && christmasLive;
  const [activeFilter, setActiveFilter] = useState<ChristmasFilterId>("all");

  const words =
    market === "eu"
      ? season.fr
      : { eyebrow: season.eyebrow, title: season.title, body: season.body, cta: season.cta.label };

  const visibleProducts = useMemo(() => {
    if (!isChristmas || activeFilter === "all") return products.slice(0, 8);
    const filtered = products.filter((p) => matchesChristmasFilter(p, activeFilter));
    return (filtered.length ? filtered : products).slice(0, 8);
  }, [isChristmas, activeFilter, products]);

  if (!products.length) return null;

  const isFr = market === "eu";
  const filters = CHRISTMAS_FILTERS.filter((f) => HOME_FILTER_IDS.includes(f.id));

  return (
    <section className="relative overflow-hidden bg-white" aria-labelledby="home-picks-title">
      <div className="page-shell relative z-10 py-10 sm:py-14">
        {isChristmas ? (
          <div className="xmas-banner-surface relative overflow-hidden rounded-2xl border border-[#0b2216]/15 p-6 text-white shadow-[0_12px_32px_rgba(8,26,16,0.16)] sm:p-8">
            <ChristmasBannerPhoto scrim="left" />
            <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              <div className="max-w-xl">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#b91c1c] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-white sm:text-[11px]">
                  <Gift className="h-3.5 w-3.5" aria-hidden />
                  {words.eyebrow}
                </span>
                <h2
                  id="home-picks-title"
                  className="mt-3 font-[family-name:var(--font-oswald)] text-3xl font-bold uppercase leading-tight text-white sm:text-4xl"
                >
                  {words.title}
                </h2>
                <p className="mt-2 text-sm leading-6 text-white/85">{words.body}</p>
              </div>
              <Link
                href={season.cta.href}
                className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] px-6 text-sm font-bold uppercase tracking-[0.08em] text-[var(--on-accent)] shadow-sm transition-colors hover:bg-[var(--accent-bright)] hover:text-white"
              >
                {words.cta} →
              </Link>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-4 rounded-2xl bg-[var(--surface)] p-6 sm:flex-row sm:items-end sm:justify-between sm:p-8">
            <div className="max-w-xl">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">
                {words.eyebrow}
              </p>
              <h2
                id="home-picks-title"
                className="mt-2 font-[family-name:var(--font-oswald)] text-3xl uppercase leading-tight text-ink sm:text-4xl"
              >
                {words.title}
              </h2>
              <p className="mt-2 text-sm leading-6 text-[var(--muted)]">{words.body}</p>
            </div>
            <Link
              href={season.cta.href}
              className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] px-6 text-sm font-semibold uppercase tracking-[0.08em] text-[var(--on-accent)]"
            >
              {words.cta}
            </Link>
          </div>
        )}

        {isChristmas ? (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Christmas gift categories">
              {filters.map((filter) => {
                const active = activeFilter === filter.id;
                return (
                  <button
                    key={filter.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveFilter(filter.id)}
                    className={cn(
                      "inline-flex min-h-9 items-center rounded-full border px-4 text-xs font-semibold transition-colors",
                      active
                        ? "border-[#c41e3a] bg-[#c41e3a] text-white shadow-xs"
                        : "border-black/15 bg-white text-[var(--text)] hover:border-[#0f2d1e] hover:bg-[#f3fbf0]",
                    )}
                  >
                    {christmasFilterLabel(filter, market)}
                  </button>
                );
              })}
            </div>
            <Link
              href={
                activeFilter === "all"
                  ? CHRISTMAS_PATH
                  : `${CHRISTMAS_PATH}?filter=${activeFilter}`
              }
              className="text-xs font-bold uppercase tracking-[0.08em] text-[#c41e3a] transition-colors hover:text-[#9f1239]"
            >
              {isFr ? "Tout le Gift Hub →" : "View full Gift Hub →"}
            </Link>
          </div>
        ) : null}

        <div className="mt-6 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 sm:gap-x-4">
          {visibleProducts.map((product) => (
            <ProductCard key={product.code} product={product} />
          ))}
        </div>
        <p className="mt-6 text-xs text-[var(--muted)]">{market === "eu" ? t("product.pricedEur") : t("product.pricedNad")}</p>
      </div>
    </section>
  );
}
