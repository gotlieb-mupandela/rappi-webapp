import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { TrackOrder } from "./track-order";

export const metadata: Metadata = {
  title: "Track your order",
  description: "Track your RAPPI Sports Hub order and DHL parcel.",
  alternates: { canonical: "/track" },
};

export default async function TrackPage({ searchParams }: { searchParams: Promise<{ order?: string | string[] }> }) {
  const { order } = await searchParams;
  return (
    <div>
      <PageHeader
        crumbs={[{ href: "/", key: "common.home" }, { key: "track.title" }]}
        titleKey="track.title"
        descriptionKey="track.intro"
      />
      <div className="page-shell py-10 lg:py-14">
        <TrackOrder initialOrder={typeof order === "string" ? order.slice(0, 40) : ""} />
      </div>
    </div>
  );
}
