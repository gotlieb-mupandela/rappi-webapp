"use client";

import { useState } from "react";
import { useLocale } from "@/components/locale-provider";
import { OrderStatusPill } from "@/components/order-status-pill";
import { ParcelTracking, loadTracking, type TrackResult } from "@/components/parcel-tracking";
import { CARD } from "@/components/account-ui";
import { useAuth } from "@/lib/stores/auth";
import { cn } from "@/lib/utils";

const INPUT =
  "mt-1.5 block h-11 w-full rounded-xl border border-black/15 bg-white px-3.5 text-[15px] text-black outline-none focus:border-black";

export function TrackOrder({ initialOrder }: { initialOrder: string }) {
  const { t } = useLocale();
  const userEmail = useAuth((s) => s.user?.email);
  const [orderId, setOrderId] = useState(initialOrder);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<TrackResult | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const res = await loadTracking(orderId.trim(), (email || userEmail || "").trim());
    setBusy(false);
    if ("error" in res) {
      setResult(null);
      setError(res.error === "notFound" ? t("track.notFound") : res.error === "tooMany" ? t("track.tooMany") : t("track.error"));
    } else {
      setResult(res);
    }
  }

  return (
    <div className="mx-auto grid max-w-xl gap-6">
      <form onSubmit={submit} className={cn(CARD, "grid gap-4 p-5 sm:p-7")}>
        <label className="text-[13px] font-semibold text-black">
          {t("track.orderNumber")}
          <input
            value={orderId}
            onChange={(e) => setOrderId(e.target.value)}
            required
            maxLength={40}
            autoCapitalize="characters"
            placeholder="RSH…"
            className={`${INPUT} font-mono uppercase`}
          />
        </label>
        <label className="text-[13px] font-semibold text-black">
          {t("track.email")}
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required={!userEmail}
            maxLength={200}
            autoComplete="email"
            placeholder={userEmail}
            className={INPUT}
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="h-11 rounded-full bg-black text-sm font-semibold text-white disabled:opacity-60"
        >
          {busy ? t("track.checking") : t("track.submit")}
        </button>
        {error ? (
          <p role="alert" className="text-sm text-[#b42318]">
            {error}
          </p>
        ) : null}
      </form>

      {result ? <TrackResultCard result={result} /> : null}
    </div>
  );
}

export function TrackResultCard({ result }: { result: TrackResult }) {
  const { t, market } = useLocale();
  const placed = new Intl.DateTimeFormat(market === "eu" ? "fr-FR" : "en-GB", {
    timeZone: "Africa/Windhoek",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(result.createdAt));
  return (
    <section id="track-result" aria-live="polite" className={cn(CARD, "grid gap-4 p-5 sm:p-7")}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono text-sm font-semibold">{result.id}</p>
          <p className="text-[13px] text-[#727772]">{t("track.placed", { date: placed })}</p>
        </div>
        <OrderStatusPill status={result.status} />
      </div>
      {result.dueAt && !result.live?.eta && ["reserved", "preparing", "shipped"].includes(result.status) ? (
        <p className="text-sm font-medium text-black">
          {t(result.pickup ? "account.readyBy" : "account.expectedBy", {
            date: new Intl.DateTimeFormat(market === "eu" ? "fr-FR" : "en-GB", {
              timeZone: "Africa/Windhoek",
              weekday: "short",
              day: "numeric",
              month: "short",
            }).format(new Date(result.dueAt)),
          })}
        </p>
      ) : null}
      <ParcelTracking result={result} />
    </section>
  );
}
