import Image from "next/image";
import Link from "next/link";
import { AudienceLandingGrid, type AudienceLandingTile } from "@/components/audience-landing";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { ChristmasPageBannerStrip } from "@/components/christmas-decor";
import { jomaFolderTileImage } from "@/lib/joma-tile-images";
import { cn } from "@/lib/utils";

export const revalidate = 604800;

export const metadata = {
  title: "SS27 Retail",
  description: "Textil and accessories SS27 and Footwear SS27 collections.",
};

const TABS = [
  { key: "textiles", label: "Textil and accessories SS27", href: "/ss27-retail" },
  { key: "footwear", label: "Footwear SS27", href: "/ss27-retail?tab=footwear" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

const TEXTILES_SS27_TILES: ReadonlyArray<{ label: string; href: string; imageSrc: string }> = [
  { label: "MEN", href: "/shop/men", imageSrc: "/brand/audience-men.png" },
  { label: "WOMEN", href: "/shop/women", imageSrc: "/joma-tiles/03b6e57ff3f8.jpg" },
  { label: "KIDS", href: "/shop/kids", imageSrc: "/joma-tiles/d581b6226a12.jpg" },
  { label: "ACCESSORIES", href: "/shop/balls-bags", imageSrc: "/joma-tiles/f9e17c7b35ae.jpg" },
];

const FOOTWEAR_SS27_FOLDERS: ReadonlyArray<{ key: string; label: string }> = [
  { key: "special-editions", label: "SPECIAL PRODUCT" },
  { key: "barefoot", label: "BAREFOOT" },
  { key: "football-surfaces", label: "FOOTBALL" },
  { key: "futsal", label: "FUTSAL" },
  { key: "turf", label: "TURF" },
  { key: "running", label: "RUNNING" },
  { key: "trail-running", label: "TRAIL" },
  { key: "outdoor-shoes", label: "OUTDOOR" },
  { key: "tennis", label: "TENNIS" },
  { key: "padel-shoes", label: "PADEL" },
  { key: "handball-shoes", label: "HANDBALL" },
  { key: "basketball-shoes", label: "BASKETBALL" },
  { key: "volleyball-shoes", label: "VOLLEYBALL" },
  { key: "comfort", label: "COMFORT" },
  { key: "lifestyle-shoes", label: "LIFESTYLE" },
  { key: "sneakers", label: "SNEAKERS" },
];

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function Ss27RetailPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const sp = await searchParams;
  const rawTab = (firstParam(sp.tab) ?? "").toLowerCase();
  const activeTab: TabKey = rawTab === "footwear" ? "footwear" : "textiles";
  const activeSpec = TABS.find((tab) => tab.key === activeTab) ?? TABS[0];

  const footwearTiles: AudienceLandingTile[] =
    activeTab === "footwear"
      ? FOOTWEAR_SS27_FOLDERS.map(({ key, label }) => ({
          label,
          href: `/shop/shoes?group=${encodeURIComponent(key)}`,
          imageSrc: jomaFolderTileImage(key) || "/brand/hub-footwear-editorial.jpg?v=2",
        }))
      : [];

  return (
    <div className="bg-white">
      <div className="border-b border-black/10 bg-[#f3f4f6]">
        <div className="page-shell flex items-center justify-center gap-6 overflow-x-auto">
          {TABS.map((tab) => {
            const isActive = activeTab === tab.key;
            return (
              <Link
                key={tab.key}
                href={tab.href}
                className={cn(
                  "whitespace-nowrap border-b-2 py-2.5 text-[13px] font-medium transition-colors",
                  isActive
                    ? "border-[#1a2346] font-semibold text-[#1a2346]"
                    : "border-transparent text-neutral-700 hover:text-[#1a2346]",
                )}
              >
                {tab.label}
              </Link>
            );
          })}
        </div>
      </div>

      <div className="page-shell pb-14 pt-6 sm:pb-16 sm:pt-7">
        <Breadcrumbs
          items={[
            { href: "/", key: "common.home" },
            { href: "/new-collections-2027", label: "New collections" },
            { label: activeSpec.label },
          ]}
        />

        <h1 className="mt-3 text-2xl font-bold tracking-tight text-[#1a2346] sm:text-[26px]">
          {activeSpec.label}
        </h1>
        <ChristmasPageBannerStrip />

        {activeTab === "footwear" ? (
          <div className="mt-5">
            <AudienceLandingGrid tiles={footwearTiles} variant="audience" />
          </div>
        ) : (
          <div className="mt-5 grid max-w-[900px] grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-3.5">
            {TEXTILES_SS27_TILES.map((tile, index) => (
              <Link
                key={tile.label}
                href={tile.href}
                prefetch={false}
                className="group flex flex-col border border-transparent bg-white transition-colors hover:border-black/20 focus-visible:border-[#1a2346]"
              >
                <div className="relative aspect-[3/4] overflow-hidden bg-[#eceff1]">
                  <Image
                    src={tile.imageSrc}
                    alt={tile.label}
                    fill
                    priority={index < 4}
                    sizes="(max-width: 640px) 50vw, 220px"
                    className="min-h-full min-w-full max-w-none object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                  />
                </div>
                <div className="flex min-h-9 items-center justify-center bg-white px-2 py-2">
                  <p className="text-center text-[11px] font-semibold uppercase tracking-[0.04em] text-[#1a1a2e]">
                    {tile.label}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
