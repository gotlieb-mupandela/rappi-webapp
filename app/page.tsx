import { HomeHero } from "@/components/home-hero";
import { HUB_COVERS } from "@/lib/hubs";

// Rebuilt weekly at most; catalogue changes refresh pages straight away via the "catalog" tag.
export const revalidate = 604800;

/** Homepage is hero-only — no featured / shop-by sections below. */
export default async function HomePage() {
  return (
    <HomeHero
      sportswearCover={HUB_COVERS.sportswear}
      runningCover="/brand/hub-running-editorial.jpg"
      lifestyleCover="/brand/hub-lifestyle-editorial.jpg?v=2"
      shoesCover="/brand/hub-footwear-editorial.jpg?v=2"
      hybridCover="/brand/hub-hybrid-editorial.jpg"
    />
  );
}
