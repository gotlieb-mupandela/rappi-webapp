import type { Metadata } from "next";
import { HomeHero } from "@/components/home-hero";
import { HomePicks } from "@/components/home-picks";
import { HomeTeamwear } from "@/components/home-teamwear";
import { NewYearHomeBanner } from "@/components/new-year";
import { isChristmasSeason } from "@/lib/christmas";
import { getChristmasHeroTiles, getHomepageChristmasPool } from "@/lib/christmas-catalog";
import { homeSeason } from "@/lib/home-picks";
import { HUB_COVERS } from "@/lib/hubs";
import { toClientProduct } from "@/lib/listing-core";
import { getProduct } from "@/lib/products";
import { isSoldOut } from "@/lib/product-stock";

export const metadata: Metadata = {
  title: { absolute: "RAPPI Sports Hub · Sportswear, boots and team kits in Namibia" },
  description: "Football boots, running shoes, school shoes, team kits and sportswear. Prices include VAT. Delivery anywhere in Namibia or free pickup at our Walvis Bay hub.",
};


// Rebuilt daily so the season block (Christmas, back to school) switches on time.
// Catalogue changes still refresh pages straight away via the "catalog" tag.
export const revalidate = 86400;

/** Hub tiles first, then a season offer with products and prices. */
export default async function HomePage() {
  const season = homeSeason();
  const christmas = isChristmasSeason();
  const heroChristmasTiles = christmas ? getChristmasHeroTiles() : [];
  const picks =
    christmas && season.id === "christmas"
      ? getHomepageChristmasPool()
      : season.codes
          .map((code) => getProduct(code))
          .filter((p): p is NonNullable<typeof p> => Boolean(p) && p!.available !== false && !isSoldOut(p!))
          .slice(0, 8)
          .map((p) => toClientProduct(p));

  return (
    <>
      <HomeHero
        sportswearCover={HUB_COVERS.sportswear}
        runningCover="/brand/hub-running-editorial.jpg"
        lifestyleCover="/brand/hub-lifestyle-editorial.jpg?v=2"
        shoesCover="/brand/hub-footwear-editorial.jpg?v=2"
        hybridCover="/brand/hub-hybrid-editorial.jpg"
        christmasTiles={heroChristmasTiles}
      />
      <NewYearHomeBanner />
      <HomePicks season={season} products={picks} />
      <HomeTeamwear />
    </>
  );
}
