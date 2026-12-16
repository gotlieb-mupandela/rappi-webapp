"use client";

import Image from "next/image";
import Link from "next/link";
import { ChristmasFairyString, useChristmasLive } from "@/components/christmas-decor";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/components/locale-provider";

const TEAMWEAR_COVER = "/brand/hub-teampro-2026.webp";

export function HomeTeamwear() {
  const { t, market } = useLocale();
  const christmasLive = useChristmasLive();
  const isFr = market === "eu";

  return (
    <section className="relative overflow-hidden border-y border-[var(--border)]">
      <div className="relative aspect-[4/5] w-full overflow-hidden rounded-none sm:aspect-[16/9] lg:aspect-[2/1]">
        <Image
          src={TEAMWEAR_COVER}
          alt={t("home.teamwearTitle")}
          fill
          sizes="100vw"
          className="max-w-none object-cover object-[center_16%]"
        />
        <div
          aria-hidden
          className="absolute inset-0 bg-gradient-to-r from-[var(--accent-dim)]/90 via-[var(--accent-dim)]/50 to-transparent"
        />
        {christmasLive ? (
          <>
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 bg-[radial-gradient(520px_320px_at_0%_20%,rgba(231,190,91,0.16),transparent_65%)]"
            />
            <ChristmasFairyString />
          </>
        ) : null}
        <div className="page-shell relative z-10 flex h-full flex-col justify-end py-12 lg:py-16">
          {christmasLive ? (
            <span className="mb-3 inline-flex w-fit items-center rounded-full border border-[#e7be5b]/60 bg-[#9f1239]/90 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#fef3c7] shadow-xs">
              {isFr ? "Précommande fêtes · Tenues 2027" : "Seasonal Pre-Order · 2027 Kits"}
            </span>
          ) : null}
          <p className="text-xs font-semibold uppercase tracking-[0.28em] text-white/70">
            {t("home.teamwearEyebrow")}
          </p>
          <h2 className="mt-3 max-w-xl font-[family-name:var(--font-oswald)] text-3xl font-bold uppercase leading-[0.95] tracking-tight text-white sm:text-5xl">
            {t("home.teamwearTitle")}
          </h2>
          <p className="mt-4 max-w-lg text-sm leading-6 text-white/80 sm:text-base">
            {t("home.teamwearBody")}
          </p>
          <div className="mt-6">
            <Button asChild size="lg">
              <Link href="/teamwear?view=quote">{t("home.teamwearCta")}</Link>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
