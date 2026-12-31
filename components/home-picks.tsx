"use client";

import Link from "next/link";
import { ProductCard } from "@/components/product-card";
import { useLocale } from "@/components/locale-provider";
import type { HomeSeason } from "@/lib/home-picks";
import type { Product } from "@/lib/types";

export function HomePicks({ season, products }: { season: HomeSeason; products: Product[] }) {
  const { t, market } = useLocale();

  const words =
    market === "eu"
      ? season.fr
      : { eyebrow: season.eyebrow, title: season.title, body: season.body, cta: season.cta.label };

  const visibleProducts = products.slice(0, 8);
  if (!visibleProducts.length) return null;

  return (
    <section className="relative overflow-hidden bg-white" aria-labelledby="home-picks-title">
      <div className="page-shell relative z-10 py-10 sm:py-14">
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

        <div className="mt-6 grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 lg:grid-cols-4 sm:gap-x-4">
          {visibleProducts.map((product) => (
            <ProductCard key={product.code} product={product} />
          ))}
        </div>
        <p className="mt-6 text-xs text-[var(--muted)]">
          {market === "eu" ? t("product.pricedEur") : t("product.pricedNad")}
        </p>
      </div>
    </section>
  );
}
