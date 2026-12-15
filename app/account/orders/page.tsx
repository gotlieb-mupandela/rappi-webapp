"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { FileText, Package, Truck } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { CARD, EmptyCard, PageHeader, Segments, SkeletonCard, orderTitle } from "@/components/account-ui";
import { useLocale } from "@/components/locale-provider";
import { sizeDisplayLabel } from "@/lib/product-stock";
import { ORDER_STATUS_LABEL, OrderStatusPill } from "@/components/order-status-pill";
import { OrderThumb } from "@/components/order-thumb";
import { ParcelTracking, loadTracking, type TrackResult } from "@/components/parcel-tracking";
import { trackingUrl } from "@/lib/tracking";
import { useAuth } from "@/lib/stores/auth";
import { useOrders } from "@/lib/stores/orders";
import type { Order } from "@/lib/types";
import { cn } from "@/lib/utils";

const STEPS = ["reserved", "preparing", "shipped", "delivered"] as const;
const FILTERS = ["all", "active", "done", "cancelled"] as const;
type Filter = (typeof FILTERS)[number];
const FILTER_LABEL: Record<Filter, string> = {
  all: "dash.filterAll",
  active: "dash.filterActive",
  done: "dash.filterDone",
  cancelled: "dash.filterCancelled",
};

function inFilter(order: Order, filter: Filter) {
  if (filter === "all") return true;
  if (filter === "done") return order.status === "delivered";
  if (filter === "cancelled") return order.status === "cancelled";
  return order.status !== "delivered" && order.status !== "cancelled";
}

function OrderCard({ order }: { order: Order }) {
  const { t, format, market } = useLocale();
  const loc = market === "eu" ? "fr-FR" : "en-GB";
  const step = STEPS.indexOf(order.status as (typeof STEPS)[number]);
  const inFlight = order.status === "reserved" || order.status === "preparing" || order.status === "shipped";
  const pickup = /pickup/i.test(order.shippingMethod);
  const courierUrl = trackingUrl(order.courier, order.trackingNumber);
  const [parcel, setParcel] = useState<TrackResult | "loading" | null>(null);
  async function showParcel() {
    if (parcel) return setParcel(null);
    setParcel("loading");
    const res = await loadTracking(order.id, order.email);
    setParcel("error" in res ? null : res);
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
              aria-expanded={Boolean(parcel)}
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
        {parcel && parcel !== "loading" ? (
          <div className="mt-5 border-t border-black/[0.07] pt-5">
            <ParcelTracking result={parcel} />
          </div>
        ) : null}
      </article>
    </li>
  );
}

export default function OrdersPage() {
  const user = useAuth((s) => s.user);
  const orders = useOrders((s) => s.orders);
  const syncRemote = useOrders((s) => s.syncRemote);
  const { t } = useLocale();
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await syncRemote();
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [syncRemote]);

  // Show every order saved on this device, plus anything pulled from Supabase.
  // Do not filter by login email — the checkout email can differ from the signed-in account.
  const visible = useMemo(() => orders.filter((o) => inFilter(o, filter)), [orders, filter]);

  if (!user) {
    return (
      <div className="page-shell py-16 text-center">
        <div className="mx-auto w-full min-w-0 max-w-lg">
          <h1 className="text-3xl font-semibold tracking-[-0.03em]">{t("account.orders")}</h1>
          <p className="mt-3 text-sm text-neutral-500">{t("account.ordersSignIn")}</p>
          <Link
            href="/login"
            className="mt-6 inline-flex h-11 items-center rounded-full bg-black px-6 text-sm font-semibold text-white"
          >
            {t("nav.signIn")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <AccountFrame
      section="orders"
    >
      <div className="flex min-w-0 flex-col gap-6 sm:gap-7">
        <PageHeader title={t("account.orders")} subtitle={t("account.ordersHint")} />

        {orders.length > 0 ? (
          <div
            role="group"
            aria-label={t("account.status")}
            className="-mx-1 flex w-full max-w-full gap-1 self-start overflow-x-auto rounded-full bg-[#eceeea] p-[3px] sm:w-auto"
          >
            {FILTERS.map((f) => {
              const n = orders.filter((o) => inFilter(o, f)).length;
              return (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filter === f}
                  onClick={() => setFilter(f)}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-[13.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/70",
                    filter === f ? "bg-white text-black shadow-[0_1px_3px_rgba(0,0,0,0.12)]" : "text-[#727772] hover:text-black",
                  )}
                >
                  {t(FILTER_LABEL[f])}
                  <span className={cn("text-xs tabular-nums", filter === f ? "text-[#3a8c18]" : "text-[#a4a9a3]")}>{n}</span>
                </button>
              );
            })}
          </div>
        ) : null}

        {loading && orders.length === 0 ? (
          <SkeletonCard lines={3} />
        ) : orders.length === 0 ? (
          <EmptyCard
            icon={<Package />}
            title={t("account.noOrders")}
            body={t("account.noOrdersHint")}
            href="/catalog"
            cta={t("common.browseCatalog")}
          />
        ) : visible.length === 0 ? (
          <EmptyCard title={t("dash.noMatch")} />
        ) : (
          <ul className="flex w-full min-w-0 flex-col gap-5">
            {visible.map((order) => (
              <OrderCard key={order.id} order={order} />
            ))}
          </ul>
        )}
      </div>
    </AccountFrame>
  );
}
