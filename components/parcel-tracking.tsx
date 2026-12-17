"use client";

import { ExternalLink } from "lucide-react";
import { useLocale } from "@/components/locale-provider";
import { formatScanTime } from "@/lib/tracking";

export type TrackResult = {
  id: string;
  status: "layby" | "reserved" | "preparing" | "shipped" | "delivered" | "cancelled";
  createdAt: string;
  dueAt: string | null;
  pickup: boolean;
  courier: string | null;
  trackingNumber: string | null;
  trackingUrl: string | null;
  live: {
    status: string;
    description: string;
    eta?: string;
    destination?: string;
    events: Array<{ at: string; description: string; location?: string }>;
  } | null;
};

export type TrackError = { error: "notFound" | "tooMany" | "error"; message?: string };

/** Load public tracking for an order (order number + checkout email). */
export async function loadTracking(orderId: string, email: string): Promise<TrackResult | TrackError> {
  try {
    const res = await fetch("/api/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId, email }),
    });
    const data = (await res.json().catch(() => ({}))) as TrackResult & { error?: string };
    if (res.ok) return data;
    if (res.status === 404) return { error: "notFound" };
    if (res.status === 429) return { error: "tooMany", message: data.error };
    return { error: "error" };
  } catch {
    return { error: "error" };
  }
}

/** Courier link, latest DHL scan and parcel history. */
export function ParcelTracking({ result, showHistory = true }: { result: TrackResult; showHistory?: boolean }) {
  const { t, market } = useLocale();
  const loc = market === "eu" ? "fr-FR" : "en-GB";
  const when = (iso: string) => formatScanTime(iso, loc);
  const courier = result.courier || "DHL";

  if (!result.trackingNumber) {
    // Only while the order is still on its way to the courier.
    return result.pickup || !["reserved", "preparing", "shipped"].includes(result.status) ? null : (
      <p className="text-sm text-[#727772]">{t("track.noTracking")}</p>
    );
  }

  const live = result.live;
  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[#3a3e3a]">
          {result.courier ? `${result.courier} · ` : ""}
          {t("track.trackingNumber")}: <span className="font-mono">{result.trackingNumber}</span>
        </p>
        {result.trackingUrl ? (
          <a
            href={result.trackingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-black/15 px-4 text-[13px] font-semibold text-black hover:bg-black/[0.04]"
          >
            {t("track.openCourier", { courier })}
            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </a>
        ) : null}
      </div>

      {live ? (
        <div className="rounded-2xl bg-[#f7f8f5] p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#727772]">{t("track.latest")}</p>
          <p className="mt-1 font-semibold text-black">{live.description || live.events[0]?.description}</p>
          {live.events[0] ? (
            <p className="text-[#727772]">
              {[live.events[0].location, when(live.events[0].at)].filter(Boolean).join(" · ")}
            </p>
          ) : null}
          {live.eta && live.status !== "delivered" ? (
            <p className="mt-1 text-[#3a3e3a]">{t("track.eta", { date: when(live.eta) })}</p>
          ) : null}
          {showHistory && live.events.length > 1 ? (
            <details className="mt-3">
              <summary className="cursor-pointer text-[13px] font-semibold text-black">{t("track.history")}</summary>
              <ol className="mt-2 space-y-2 border-l border-black/10 pl-4">
                {live.events.map((e, i) => (
                  <li key={`${e.at}-${i}`}>
                    <p className="text-black">{e.description}</p>
                    <p className="text-xs text-[#727772]">{[e.location, when(e.at)].filter(Boolean).join(" · ")}</p>
                  </li>
                ))}
              </ol>
            </details>
          ) : null}
        </div>
      ) : result.trackingUrl ? (
        <p className="text-[#727772]">{t("track.liveUnavailable")}</p>
      ) : null}
    </div>
  );
}
