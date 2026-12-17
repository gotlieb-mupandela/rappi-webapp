"use client";

import { BlackFridayBanner } from "@/components/black-friday";
import { ChristmasHeroBanner, useChristmasLive } from "@/components/christmas-decor";
import { HubTile } from "@/components/hub-tile";
import { useLocale } from "@/components/locale-provider";
import type { ChristmasHeroTile } from "@/lib/christmas";
import { homeTileLayout } from "@/lib/home-tiles";
import { hubNav } from "@/lib/i18n/labels";
import type { Product } from "@/lib/types";

const TEAMWEAR_COVER = "/brand/hub-teampro-2026.webp";
const TEAMWEAR_CHRISTMAS_COVER = "/christmas/teamwear-christmas.webp";
const RUNNING_COVER = "/brand/hub-running-editorial.jpg";
const LIFESTYLE_COVER = "/brand/hub-lifestyle-editorial.jpg?v=2";
const FOOTWEAR_COVER = "/brand/hub-footwear-editorial.jpg?v=2";
const HYBRID_COVER = "/brand/hub-hybrid-editorial.jpg";

export function HomeHero({
  sportswearCover,
  sportswearProduct,
  shoesCover = FOOTWEAR_COVER,
  shoesProduct,
  lifestyleCover = LIFESTYLE_COVER,
  lifestyleProduct,
  runningCover = RUNNING_COVER,
  runningProduct,
  hybridCover = HYBRID_COVER,
  kidsCover,
  kidsProduct,
  kidsHref = "/shop/shoes?group=running",
  christmasTiles = [],
}: {
  sportswearCover?: string;
  sportswearProduct?: Product;
  shoesCover?: string;
  shoesProduct?: Product;
  lifestyleCover?: string;
  lifestyleProduct?: Product;
  runningCover?: string;
  runningProduct?: Product;
  hybridCover?: string;
  kidsCover?: string;
  kidsProduct?: Product;
  kidsHref?: string;
  christmasTiles?: ChristmasHeroTile[];
}) {
  const { t, market } = useLocale();
  const christmasLive = useChristmasLive();
  const giftPickTag = market === "eu" ? "Idée cadeau" : "Gift pick";
  const teamwear = homeTileLayout("teamwear");
  const sportswear = homeTileLayout("sportswear");
  const running = homeTileLayout("running");
  const lifestyle = homeTileLayout("lifestyle");
  const footwear = homeTileLayout("footwear");
  const kids = homeTileLayout("kids");

  return (
    <section className="bg-white">
      <div className="page-shell py-3 sm:py-4 lg:flex lg:min-h-[calc(100dvh-var(--header-h)-env(safe-area-inset-top))] lg:flex-col lg:py-5">
        <h1 className="sr-only">{t("home.title")}</h1>
        <BlackFridayBanner />
        <ChristmasHeroBanner tiles={christmasTiles} />
        {/*
          Joma-style 2×4 bento:
          [ teamwear 2 ] [ sportswear 1 ] [ running 1 ]
          [ lifestyle 1 ] [ footwear 1 ] [ hybrid 2 ]
          Equal row heights; every tile fills with object-cover.
        */}
        <div className="grid min-h-0 flex-1 grid-cols-2 grid-rows-[minmax(12rem,1fr)_minmax(12rem,1fr)] gap-2 sm:gap-2.5 md:grid-cols-4 md:grid-rows-[minmax(14rem,1fr)_minmax(14rem,1fr)] md:gap-3 lg:gap-3.5">
          <HubTile
            slug="teampro-2026"
            name={t("home.teamwearEyebrow")}
            href="/teamwear"
            imageSrc={christmasLive ? TEAMWEAR_CHRISTMAS_COVER : TEAMWEAR_COVER}
            size="large"
            fill
            imageFit="cover"
            imagePosition="object-[center_12%]"
            showLabel
            priority
            className={teamwear.className}
          />

          <HubTile
            slug="teamwear-pro"
            name={t("home.tileTeamwearPro")}
            href="/shop/men?group=teamwear-pro-2026"
            product={sportswearProduct}
            imageSrc={sportswearCover}
            size="medium"
            fill
            imageFit="cover"
            imagePosition="object-top"
            priority
            className={sportswear.className}
          />

          <HubTile
            slug="running-fitness"
            name={hubNav("running-fitness", t)}
            href="/category/running-fitness"
            product={runningProduct}
            imageSrc={runningCover}
            size="medium"
            fill
            imageFit="cover"
            imagePosition="object-[center_18%]"
            priority
            className={running.className}
          />

          <HubTile
            slug="ss27-retail"
            name={t("home.tileSs27Retail")}
            href="/ss27-retail"
            product={lifestyleProduct}
            imageSrc={lifestyleCover}
            size="medium"
            fill
            imageFit="cover"
            imagePosition="object-[center_18%]"
            className={lifestyle.className}
          />

          <HubTile
            slug="shoes"
            nameHub="shoes"
            href="/shop/shoes"
            product={shoesProduct}
            imageSrc={shoesCover}
            size="medium"
            fill
            imageFit="cover"
            imagePosition="object-center"
            pillBadge={christmasLive ? giftPickTag : undefined}
            className={footwear.className}
          />

          <HubTile
            slug="hybrid-performance"
            name="RAPPI PERFORMANCE & HYBRID"
            subtitle="When every second counts, gear makes all the difference."
            href={kidsHref}
            product={kidsProduct}
            imageSrc={kidsCover ?? hybridCover}
            size="large"
            fill
            tone="dark"
            labelPosition="bottom"
            imageFit="cover"
            imagePosition="object-center"
            className={kids.className}
          />
        </div>
      </div>
    </section>
  );
}
