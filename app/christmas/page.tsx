import type { Metadata } from "next";
import { ChristmasHubView } from "@/components/christmas-hub-view";
import { getChristmasHubSnapshot } from "@/lib/christmas-catalog";

export const metadata: Metadata = {
  title: "Christmas Gift Hub",
  description:
    "Christmas gifts they will actually use: football boots, match balls, running shoes, swimwear, kids' gear and sports bags at RAPPI Sports Hub. Free Walvis Bay pickup or delivery anywhere in Namibia.",
};

// Prerendered statically + revalidated daily so /christmas loads instantly on mobile.
export const dynamic = "force-static";
export const revalidate = 86400;

export default function ChristmasPage() {
  const { products, buckets } = getChristmasHubSnapshot(28);
  return <ChristmasHubView products={products} buckets={buckets} />;
}
