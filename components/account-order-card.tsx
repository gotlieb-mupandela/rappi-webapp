"use client";

import { useState } from "react";
import { FileText, Truck } from "lucide-react";
import { CARD, Segments, orderTitle } from "@/components/account-ui";
import { useLocale } from "@/components/locale-provider";
import { ORDER_STATUS_LABEL, OrderStatusPill } from "@/components/order-status-pill";
import { OrderThumb } from "@/components/order-thumb";
import { ParcelTracking, loadTracking, type TrackResult } from "@/components/parcel-tracking";
import { sizeDisplayLabel } from "@/lib/product-stock";
import { useOrders } from "@/lib/stores/orders";
import { trackingUrl } from "@/lib/tracking";
import type { Order } from "@/lib/types";
import { cn } from "@/lib/utils";

const STEPS = ["reserved", "preparing", "shipped", "delivered"] as const;

export function OrderCard({ order }: { order: Order }) {
  const { t, format, market } = useLocale();
  const loc = market === "eu" ? "fr-FR" : "en-GB";
  const step = STEPS.indexOf(order.status as (typeof STEPS)[number]);
  const inFlight = order.status === "reserved" || order.status === "preparing" || order.status === "shipped";
  const pickup = /pickup/i.test(order.shippingMethod);
  const courierUrl = trackingUrl(order.courier, order.trackingNumber);
  const syncRemote = useOrders((s) => s.syncRemote);
  const [parcel, setParcel] = useState<TrackResult | "loading" | "error" | null>(null);
  async function showParcel() {
    if (parcel && parcel !== "loading") return setParcel(null);
    setParcel("loading");
    const res = await loadTracking(order.id, order.email);
    if ("error" in res) return setParcel("error");
    setParcel(res);
    // DHL may have just confirmed delivery: pull the new status into this list.
    if (res.status !== order.status) void syncRemote();
  }
  const date = (iso: string, opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(loc, { timeZone: "Africa/Windhoek", ...opts }).format(new Date(iso));

  return (
    <li id={`order-${order.id}`} className="scroll-mt-28">
      <article className={cn(CARD, "p-5 target:ring-2 target:ring-[var(--accent)] sm:p-7")}>
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex shrink-0 -space-x-4">
              {order.items.slice(0, 3).map((line, i) => (
                <OrderThumb
                  key={`${line.code}-${i}`}
                  code={line.code}
                  alt={line.name}
                  sizes="60px"
                  className="h-[60px] w-[60px] rounded-2xl ring-2 ring-white"
                />
              ))}
            </div>
            <div className="min-w-0">
              <p className="truncate text-[17px] font-semibold tracking-[-0.02em]">{orderTitle(order, t)}</p>
              <p className="mt-0.5 text-[13px] text-[#727772]">
                <span className="font-mono text-xs">{order.id}</span>
                {" · "}
                <time dateTime={order.createdAt}>
                  {date(order.createdAt, { day: "numeric", month: "short", year: "numeric" })}
                </time>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 sm:flex-col sm:items-end sm:gap-1.5">
            <OrderStatusPill status={order.status} />
            <p className="text-[19px] font-semibold tracking-[-0.025em] tabular-nums">{format(order.total)}</p>
          </div>
        </div>

        {step >= 0 ? (
          <div className="mt-6">
            <Segments
              states={STEPS.map((_, i) =>
                order.status === "delivered" || i < step ? "done" : i === step ? "now" : "todo",
              )}
            />
            <ol aria-label={t("account.status")} className="mt-2.5 grid grid-cols-4 gap-2">
              {STEPS.map((s, i) => (
                <li
                  key={s}
                  aria-current={i === step ? "step" : undefined}
                  className={cn(
                    "min-w-0 truncate text-[12.5px]",
                    i === step ? "font-semibold text-black" : "text-[#727772]",
                  )}
                >
                  {t(ORDER_STATUS_LABEL[s])}
                </li>
              ))}
            </ol>
          </div>
        ) : null}

        <ul className="mt-6 divide-y divide-black/[0.07] rounded-[20px] bg-[#f7f8f5] px-4">
          {order.items.map((line, i) => (
            <li key={`${line.code}-${line.size}-${i}`} className="flex items-center justify-between gap-4 py-3 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-medium text-black">{line.name}</span>
                <span className="block text-xs text-[#727772]">
                  {[line.size ? sizeDisplayLabel(line.size, undefined, market) : null, `× ${line.qty}`].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span className="shrink-0 tabular-nums text-[#3a3e3a]">{format(line.price * line.qty)}</span>
            </li>
          ))}
        </ul>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="min-w-0 text-sm leading-6">
            {order.dueAt && inFlight ? (
              <p className="font-medium text-black">
                {t(pickup ? "account.readyBy" : "account.expectedBy", {
                  date: date(order.dueAt, { weekday: "short", day: "numeric", month: "short" }),
                })}
              </p>
            ) : null}
            {order.courier || order.trackingNumber ? (
              <p className="text-[#727772]">
                {order.courier}
                {order.courier && order.trackingNumber ? " · " : ""}
                {order.trackingNumber ? (
                  courierUrl ? (
                    <a href={courierUrl} target="_blank" rel="noopener noreferrer" className="font-medium text-black underline underline-offset-2">
                      {t("account.trackingNumber", { number: order.trackingNumber })}
                    </a>
                  ) : (
                    t("account.trackingNumber", { number: order.trackingNumber })
                  )
                ) : null}
              </p>
            ) : null}
            <p className="break-words text-[#727772]">
              {order.name}, {order.address}, {order.city}, {order.country}
            </p>
            {order.discountAmount != null && order.discountAmount > 0 ? (
              <p className="text-[#727772]">
                {t("account.discountNote", {
                  code: order.discountCode || t("checkout.discountCode"),
                  rate: String(order.discountRate ?? 0),
                })}
              </p>
            ) : null}
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
          {order.remote && order.trackingNumber && order.status !== "cancelled" ? (
            <button
              type="button"
              onClick={() => void showParcel()}
              aria-expanded={typeof parcel === "object" && parcel !== null}
              disabled={parcel === "loading"}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-black/15 px-5 text-[13.5px] font-semibold text-black hover:bg-black/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/70"
            >
              <Truck className="h-4 w-4" aria-hidden />
              {parcel === "loading" ? t("track.checking") : t("track.trackParcel")}
            </button>
          ) : null}
          {order.remote ? (
            <a
              href={`/api/orders/${encodeURIComponent(order.id)}/invoice`}
              className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-black px-5 text-[13.5px] font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/70 focus-visible:ring-offset-2"
            >
              <FileText className="h-4 w-4" aria-hidden />
              {t("account.downloadInvoice")}
            </a>
          ) : null}
          </div>
        </div>
        {parcel === "error" ? (
          <p role="alert" className="mt-4 text-sm text-[#b42318]">
            {t("track.error")}
          </p>
        ) : parcel && parcel !== "loading" ? (
          <div className="mt-5 border-t border-black/[0.07] pt-5">
            <ParcelTracking result={parcel} />
          </div>
        ) : null}
      </article>
    </li>
  );
}
