import type { Metadata } from "next";
import Link from "next/link";
import { AudienceLandingGrid, type AudienceLandingTile } from "@/components/audience-landing";
import { PageHeader } from "@/components/page-header";
import { jomaFolderTileImage } from "@/lib/joma-tile-images";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: "New collections 2027",
  description: "New 2027 collections at RAPPI Sports Hub.",
};


export const revalidate = 604800;

const TABS = [
  { key: "footwear", label: "Footwear FW27", href: "/new-collections-2027?tab=footwear" },
  { key: "textiles", label: "Textiles FW27", href: "/new-collections-2027?tab=textiles" },
  { key: "teamwear", label: "Teamwear 2027", href: "/new-collections-2027?tab=teamwear" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

const ROOT_TILES: AudienceLandingTile[] = [
  {
    label: "FOOTWEAR FW27",
    href: "/new-collections-2027?tab=footwear",
    imageSrc: "/brand/hub-footwear-editorial.jpg?v=2",
  },
  {
    label: "TEXTILES FW27",
    href: "/new-collections-2027?tab=textiles",
    imageSrc: "/brand/hub-lifestyle-editorial.jpg?v=2",
  },
  {
    label: "TEAMWEAR 2027",
    href: "/new-collections-2027?tab=teamwear",
    imageSrc: "/brand/hub-teampro-2026.webp",
  },
];

const FOOTWEAR_FW27_FOLDERS: ReadonlyArray<{ key: string; label: string }> = [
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

const TEXTILES_TILES: AudienceLandingTile[] = [
  { label: "MEN", href: "/shop/men", imageSrc: "/brand/audience-men.png" },
  { label: "WOMEN", href: "/shop/women", imageSrc: "/brand/audience-women.png" },
  { label: "KIDS", href: "/shop/kids", imageSrc: "/brand/hub-kids.png" },
  { label: "ACCESSORIES", href: "/shop/balls-bags", imageSrc: "/brand/hub-sportswear.png" },
];

const TEAMWEAR_TILES: AudienceLandingTile[] = [
  {
    label: "MEN",
    href: "/shop/men?group=teamwear-pro-2026",
    imageSrc: "/brand/hub-teampro-2026.webp",
  },
  {
    label: "WOMEN",
    href: "/shop/women?group=w-teamwear-pro-2026",
    imageSrc: "/brand/audience-women-teamwear.png",
  },
  {
    label: "ACCESSORIES",
    href: "/shop/sportswear?group=acc-teamwear",
    imageSrc: "/brand/hub-sportswear.png",
  },
];

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function NewCollections2027Page({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const sp = await searchParams;
  const rawTab = (firstParam(sp.tab) ?? "").toLowerCase();
  const activeTab: TabKey | null =
    rawTab === "footwear" || rawTab === "textiles" || rawTab === "teamwear" ? rawTab : null;

  const activeSpec = TABS.find((t) => t.key === activeTab) ?? null;

  let tiles: AudienceLandingTile[] = ROOT_TILES;
  let variant: "audience" | "kits" | "kids" = "kits";

  if (activeTab === "footwear") {
    tiles = FOOTWEAR_FW27_FOLDERS.map(({ key, label }) => ({
      label,
      href: `/shop/shoes?group=${encodeURIComponent(key)}`,
      imageSrc: jomaFolderTileImage(key) || "/brand/hub-footwear-editorial.jpg?v=2",
    }));
    variant = "audience";
  } else if (activeTab === "textiles") {
    tiles = TEXTILES_TILES;
    variant = "kids";
  } else if (activeTab === "teamwear") {
    tiles = TEAMWEAR_TILES;
    variant = "kits";
  }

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

      <PageHeader
        crumbs={
          activeSpec
            ? [
                { href: "/", key: "common.home" },
                { href: "/new-collections-2027", label: "New collections 2027" },
                { label: activeSpec.label },
              ]
            : [{ href: "/", key: "common.home" }, { label: "New collections 2027" }]
        }
        title={activeSpec ? activeSpec.label : "New collections 2027"}
      />

      <div className="page-shell pb-10 pt-2 sm:pb-12 sm:pt-3">
        <AudienceLandingGrid tiles={tiles} variant={variant} />
      </div>
    </div>
  );
}
