import type { Metadata } from "next";
import { ChristmasHubView } from "@/components/christmas-hub-view";
import { CHRISTMAS_FILTERS, type ChristmasFilterId } from "@/lib/christmas";
import { getChristmasHubProducts } from "@/lib/christmas-catalog";

export const metadata: Metadata = {
  title: "Christmas Gift Hub",
  description:
    "Christmas gifts they will actually use: football boots, match balls, running shoes, swimwear, kids' gear and sports bags at RAPPI Sports Hub. Free Walvis Bay pickup or delivery anywhere in Namibia.",
};

// Refresh daily; catalog updates revalidate immediately via the "catalog" tag.
export const revalidate = 86400;

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

const VALID_FILTERS = new Set<string>(CHRISTMAS_FILTERS.map((f) => f.id));

export default async function ChristmasPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const sp = await searchParams;
  const raw = (firstParam(sp.filter) ?? "all").toLowerCase();
  const activeFilter: ChristmasFilterId = VALID_FILTERS.has(raw)
    ? (raw as ChristmasFilterId)
    : "all";
  const products = getChristmasHubProducts(activeFilter, 48);

  return <ChristmasHubView activeFilter={activeFilter} products={products} />;
}
