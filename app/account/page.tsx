"use client";

import Link from "next/link";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowRight, ArrowUpRight, Bell, Copy, FileText, Globe, Link2, Trash2, Truck, Wallet } from "lucide-react";
import { toast } from "sonner";
import { AccountFrame } from "@/components/account-frame";
import { useLocale } from "@/components/locale-provider";
import { OrderStatusPill, ORDER_STATUS_LABEL } from "@/components/order-status-pill";
import { OrderThumb } from "@/components/order-thumb";
import { CARD, Chip, LaybyRing, Segments, Skeleton, SoftPill, orderTitle } from "@/components/account-ui";
import { Sparkline, creatorEarnings } from "@/components/creator-bits";
import { PushToggle } from "@/components/push-toggle";
import { SettingCell } from "@/components/setting-cell";
import { CREATOR_DEFAULT_RATE, browserOrigin, creatorLink } from "@/lib/creators";
import { useCreatorDashboard, type CreatorDashboard } from "@/lib/creator-dashboard";
import type { Database } from "@/lib/database.types";
import { formatPrice } from "@/lib/format";
import { MARKETS } from "@/lib/i18n/config";
import { laybyBalance, laybyState, laybySuggested } from "@/lib/layby";
import { laybyOverview } from "@/lib/layby-view";
import { useAuth } from "@/lib/stores/auth";
import { useOrders } from "@/lib/stores/orders";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type { Order } from "@/lib/types";
import { cn } from "@/lib/utils";
import { displayName } from "@/lib/auth/session";

type LaybySummary = Pick<
  Database["public"]["Tables"]["laybys"]["Row"],
  "id" | "status" | "total" | "paid" | "opened_at" | "final_due_at" | "last_payment_at"
>;

const WINDHOEK = "Africa/Windhoek";

const ACTIVE_STATUSES: Order["status"][] = ["reserved", "preparing", "shipped"];
const STEPS = ["reserved", "preparing", "shipped", "delivered"] as const;

/** Renders `<b>…</b> ` inside a translated sentence as bold text. */
function Rich({ text }: { text: string }) {
  return (
    <>
      {text.split(/<b>(.*?)<\/b>/g).map((part, i) =>
        i % 2 === 1 ? (
          <b key={i} className="font-semibold text-black">
            {part}
          </b>
        ) : (
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

/* ───────────────────────────── hero: active order ───────────────────────────── */

function Hero({ order, hasOrders }: { order: Order | undefined; hasOrders: boolean }) {
  const { t, market } = useLocale();
  const loc = market === "eu" ? "fr-FR" : "en-GB";
  const shortDay = (iso: string) =>
    new Intl.DateTimeFormat(loc, { weekday: "short", day: "numeric", month: "short", timeZone: WINDHOEK }).format(
      new Date(iso),
    );

  const shell =
    "relative flex min-h-[420px] flex-col overflow-hidden rounded-[32px] p-6 text-white shadow-[0_1px_2px_rgba(0,0,0,0.2),0_24px_48px_-20px_rgba(11,12,11,0.55),inset_0_1px_0_rgba(255,255,255,0.08)] sm:min-h-[396px] sm:p-[34px] [background:radial-gradient(70%_90%_at_100%_100%,rgba(88,184,44,0.34)_0%,rgba(88,184,44,0)_60%),radial-gradient(60%_70%_at_0%_0%,#1c211c_0%,#0b0c0b_70%)]";
  const slashes = (
    <>
      <span aria-hidden className="pointer-events-none absolute -bottom-10 right-[110px] h-[300px] w-[90px] -skew-x-[24deg] rounded-[10px] bg-gradient-to-b from-[#7cd84c]/0 to-[#7cd84c]/[0.22] sm:right-[150px] sm:w-[120px]" />
      <span aria-hidden className="pointer-events-none absolute -bottom-10 right-5 h-[190px] w-[56px] -skew-x-[24deg] rounded-[10px] bg-gradient-to-b from-[#7cd84c]/0 to-[#7cd84c]/[0.16] sm:right-6 sm:w-[70px]" />
    </>
  );

  if (!order) {
    return (
      <section className={shell}>
        {slashes}
        <div className="relative max-w-md">
          <h2 className="text-[26px] font-semibold leading-[1.12] tracking-[-0.035em] sm:text-[31px]">
            {t("dash.heroEmptyTitle")}
          </h2>
          <p className="mt-3 text-[14.5px] leading-6 text-white/60">{t("dash.heroEmptyBody")}</p>
        </div>
        <div className="relative mt-auto flex flex-wrap gap-2.5 pt-8">
          <Link
            href="/catalog"
            className="inline-flex h-9 items-center gap-2 rounded-full bg-white px-4 text-[13.5px] font-semibold text-black"
          >
            {t("common.browseCatalog")}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
          {hasOrders ? (
            <Link
              href="/account/orders"
              className="inline-flex h-9 items-center rounded-full bg-white/10 px-4 text-[13.5px] font-semibold ring-1 ring-inset ring-white/[0.12]"
            >
              {t("dash.viewOrders")}
            </Link>
          ) : null}
        </div>
      </section>
    );
  }

  const current = STEPS.indexOf(order.status as (typeof STEPS)[number]);
  const stepStates = STEPS.map((_, i) => (i < current ? "done" : i === current ? "now" : "todo")) as (
    | "done"
    | "now"
    | "todo"
  )[];
  const title =
    order.status === "shipped"
      ? t("dash.heroShipped")
      : order.status === "preparing"
        ? t("dash.heroPreparing")
        : t("dash.heroReserved");
  const units = order.items.reduce((n, l) => n + l.qty, 0);
  const pickup = /pickup/i.test(order.shippingMethod);
  const photos = order.items.slice(0, 3);

  const sub = (i: number) => {
    if (i === 0) return shortDay(order.createdAt);
    if (i === STEPS.length - 1) return order.dueAt ? t("dash.stepEst", { date: shortDay(order.dueAt) }) : "";
    return i < current ? t("dash.stepDone") : i === current ? t("dash.stepNow") : "";
  };

  return (
    <section className={shell}>
      {slashes}

      <div className="relative flex items-center gap-3">
        <span className="inline-flex h-7 items-center gap-2 rounded-full bg-[#7cd84c]/[0.16] pl-2.5 pr-3 text-[13px] font-semibold text-[#9be26d]">
          <span aria-hidden className="h-[7px] w-[7px] rounded-full bg-[#9be26d] shadow-[0_0_0_4px_rgba(155,226,109,0.22)]" />
          {t(ORDER_STATUS_LABEL[order.status])}
        </span>
        <span className="font-mono text-[13px] text-white/50">{order.id}</span>
      </div>

      <div className="relative mt-5 max-w-[190px] @[520px]:max-w-[300px] @[680px]:max-w-[380px]">
        <h2 className="text-[24px] font-semibold leading-[1.12] tracking-[-0.035em] @[520px]:text-[28px] @[680px]:text-[31px]">{title}</h2>
        <p className="mt-2.5 text-[14.5px] leading-6 text-white/60">
          <b className="font-semibold text-white/90">{t.plural("count.items", units)}</b>
          {order.courier ? ` · ${order.courier}` : ""}
          {order.trackingNumber ? (
            <>
              <br />
              {t("account.trackingNumber", { number: order.trackingNumber })}
            </>
          ) : null}
        </p>
      </div>

      {photos.length > 0 ? (
        <div
          aria-hidden
          className="pointer-events-none absolute right-2 top-6 h-[190px] w-[250px] origin-top-right scale-[0.55] @[520px]:right-8 @[520px]:top-6 @[520px]:scale-[0.8] @[680px]:scale-100"
        >
          {photos.map((line, i) => {
            const spots =
              photos.length === 1
                ? ["left-[70px] top-2 rotate-[-1deg] z-10"]
                : photos.length === 2
                  ? ["left-[34px] top-6 -rotate-[8deg]", "left-[108px] top-2 rotate-[3deg] z-10"]
                  : ["left-0 top-6 -rotate-[9deg]", "left-[140px] top-[26px] rotate-[8deg]", "left-[70px] top-2 -rotate-1 z-10"];
            return (
              <OrderThumb
                key={`${line.code}-${i}`}
                code={line.code}
                alt={line.name}
                sizes="112px"
                className={cn(
                  "absolute h-[150px] w-[112px] rounded-[22px] shadow-[0_18px_30px_-10px_rgba(0,0,0,0.6),0_0_0_1px_rgba(255,255,255,0.1)]",
                  spots[i],
                )}
              />
            );
          })}
          {order.items.length > 3 ? (
            <span className="absolute -right-1.5 bottom-0.5 z-20 flex h-7 items-center rounded-full bg-[#0b0c0b]/80 px-3 text-[12.5px] font-semibold ring-1 ring-inset ring-white/[0.14] backdrop-blur-md">
              +{order.items.length - 3}
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="relative mt-auto pt-8">
        <Segments states={stepStates} dark />
        <ol className="mt-3 grid grid-cols-4 gap-1.5 sm:gap-2">
          {STEPS.map((step, i) => (
            <li key={step} className="min-w-0 text-[12.5px] leading-[1.35] text-white/50">
              <span className={cn("block truncate text-[13.5px] font-semibold tracking-[-0.01em]", i <= current ? "text-white/90" : "text-white/55")}>
                {t(ORDER_STATUS_LABEL[step])}
              </span>
              <span className="block truncate">{sub(i)}</span>
            </li>
          ))}
        </ol>

        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          <Link
            href={`/account/orders#order-${encodeURIComponent(order.id)}`}
            className="inline-flex h-9 items-center gap-2 rounded-full bg-white px-4 text-[13.5px] font-semibold text-black"
          >
            <Truck className="h-4 w-4" aria-hidden />
            {t("dash.trackOrder")}
          </Link>
          {order.remote ? (
            <a
              href={`/api/orders/${encodeURIComponent(order.id)}/invoice`}
              className="inline-flex h-9 items-center gap-2 rounded-full bg-white/10 px-4 text-[13.5px] font-semibold ring-1 ring-inset ring-white/[0.12]"
            >
              <FileText className="h-4 w-4" aria-hidden />
              {t("dash.invoice")}
            </a>
          ) : null}
          {order.dueAt ? (
            <p className="w-full text-[13.5px] text-white/55 sm:ml-auto sm:w-auto sm:text-right">
              {t(pickup ? "account.readyBy" : "account.expectedBy", { date: shortDay(order.dueAt) })}
            </p>
          ) : null}
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────────────── layby card ───────────────────────────────── */

function LaybyCard({ laybys }: { laybys: LaybySummary[] | null }) {
  const { t, market } = useLocale();
  const loc = market === "eu" ? "fr-FR" : "en-GB";
  const day = (d: Date | string) =>
    new Intl.DateTimeFormat(loc, { day: "numeric", month: "short", timeZone: WINDHOEK }).format(new Date(d));

  const active = (laybys ?? []).find((l) => {
    const s = laybyState(l);
    return s === "active" || s === "overdue";
  });

  const head = (right?: ReactNode) => (
    <div className="flex items-center gap-2.5">
      <Chip>
        <Wallet />
      </Chip>
      <h2 className="text-[16.5px] font-semibold tracking-[-0.02em]">{t("account.laybysTitle")}</h2>
      {right ? <span className="ml-auto">{right}</span> : null}
    </div>
  );

  if (laybys === null) {
    return (
      <section className={cn(CARD, "flex flex-col p-7")}>
        {head()}
        <Skeleton className="mt-6 h-32 w-full" />
        <Skeleton className="mt-auto h-14 w-full" />
      </section>
    );
  }

  if (!active) {
    return (
      <section className={cn(CARD, "flex flex-col p-7")}>
        {head()}
        <p className="mt-6 text-[19px] font-semibold leading-tight tracking-[-0.03em]">{t("dash.laybyEmptyTitle")}</p>
        <p className="mb-6 mt-2 text-[14px] leading-6 text-[#727772]">{t("dash.laybyEmptyBody")}</p>
        <Link
          href={laybys.length > 0 ? "/account/laybys" : "/catalog"}
          className="mt-auto inline-flex h-11 items-center justify-center gap-2 self-start rounded-full bg-black px-5 text-[14.5px] font-semibold text-white"
        >
          {laybys.length > 0 ? t("dash.laybyViewAll") : t("common.browseCatalog")}
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </section>
    );
  }

  const { total, pct, steps: planSteps, nextDate } = laybyOverview(active);
  const stepLabel = { deposit: "dash.laybyDeposit", instalment: "dash.laybyInstalment", final: "dash.laybyFinal" } as const;
  const steps = planSteps.map((s) => ({ ...s, label: t(stepLabel[s.kind]) }));
  const overdue = laybyState(active) === "overdue";

  return (
    <section className={cn(CARD, "flex flex-col p-7")}>
      {head(
        <SoftPill tone={overdue ? "amber" : "green"}>
          {overdue ? t("dash.laybyOverdue") : t("dash.laybyOnTrack")}
        </SoftPill>,
      )}

      <div className="mt-5 flex items-center gap-5">
        <LaybyRing pct={pct} label={t("dash.laybyPaid")} />
        <div className="min-w-0">
          <small className="block text-[13px] text-[#727772]">{t("dash.laybyRemaining")}</small>
          <b className="mt-0.5 block text-[24px] font-semibold leading-[1.1] tracking-[-0.035em] tabular-nums min-[1500px]:text-[27px]">
            {formatPrice(laybyBalance(active))}
          </b>
          <span className="text-[13px] text-[#727772]">{t("dash.laybyOf", { total: formatPrice(total) })}</span>
        </div>
      </div>

      <div className="mt-6">
        <Segments states={steps.map((s) => (s.done ? "done" : "todo"))} />
        <ol className="mt-2.5 grid grid-cols-4 gap-1.5 text-xs leading-[1.3] text-[#727772]">
          {steps.map((s, i) => (
            <li key={i} className="min-w-0">
              <b className="block truncate text-[12.5px] font-semibold text-black">{s.label}</b>
              {day(s.date)}
            </li>
          ))}
        </ol>
      </div>

      <div className="mt-auto flex items-center gap-3 rounded-[20px] bg-[#f4f5f2] py-3 pl-4 pr-3 sm:mt-6">
        <div className="min-w-0">
          <small className="block whitespace-nowrap text-[12.5px] text-[#727772]">{t("dash.laybyNext", { date: day(nextDate) })}</small>
          <b className="text-base font-semibold tracking-[-0.02em] tabular-nums">{formatPrice(laybySuggested(active))}</b>
        </div>
        <Link
          href={`/account/laybys/${active.id}`}
          className="ml-auto inline-flex h-9 shrink-0 items-center rounded-full bg-black px-4 text-[13.5px] font-semibold text-white"
        >
          {t("dash.payNow")}
        </Link>
      </div>
    </section>
  );
}

/* ───────────────────────────────── recent orders ───────────────────────────────── */

function RecentOrders({ orders }: { orders: Order[] }) {
  const { t, format, market } = useLocale();
  const loc = market === "eu" ? "fr-FR" : "en-GB";
  const recent = orders.slice(0, 3);

  return (
    <section className={cn(CARD, "flex flex-col px-3 pb-3 pt-6")}>
      <div className="flex items-center gap-2.5 px-4 pb-2">
        <h2 className="text-[16.5px] font-semibold tracking-[-0.02em]">{t("account.recentOrders")}</h2>
        {orders.length > 0 ? (
          <Link
            href="/account/orders"
            className="ml-auto inline-flex items-center gap-1 text-sm font-semibold text-[#3a8c18] transition-colors hover:text-black"
          >
            {t("account.viewAllOrders", { n: orders.length })}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        ) : null}
      </div>

      {recent.length === 0 ? (
        <div className="px-4 pb-5 pt-2">
          <p className="text-[15px] font-semibold">{t("account.noOrders")}</p>
          <p className="mt-1 text-sm leading-5 text-[#727772]">{t("account.noOrdersHint")}</p>
          <Link
            href="/catalog"
            className="mt-4 inline-flex h-10 items-center rounded-full bg-black px-5 text-sm font-semibold text-white"
          >
            {t("common.browseCatalog")}
          </Link>
        </div>
      ) : (
        <ul className="flex flex-1 flex-col justify-evenly">
          {recent.map((order) => (
            <li
              key={order.id}
              className="relative before:absolute before:left-[92px] before:right-4 before:top-0 before:h-px before:bg-black/[0.07] first:before:hidden"
            >
              <Link
                href={`/account/orders#order-${encodeURIComponent(order.id)}`}
                className="grid grid-cols-[52px_minmax(0,1fr)_auto] items-center gap-x-4 rounded-[20px] px-4 py-3 transition-colors hover:bg-[#f7f8f5] sm:grid-cols-[60px_minmax(0,1fr)_auto_auto]"
              >
                <OrderThumb
                  code={order.items[0]?.code}
                  alt={order.items[0]?.name ?? order.id}
                  sizes="60px"
                  className="h-[52px] w-[52px] rounded-2xl ring-1 ring-inset ring-black/5 sm:h-[60px] sm:w-[60px]"
                />
                <div className="min-w-0">
                  <p className="truncate text-[15.5px] font-semibold tracking-[-0.018em]">{orderTitle(order, t)}</p>
                  <p className="mt-0.5 truncate text-[13px] text-[#727772]">
                    <span className="font-mono text-xs">{order.id}</span>
                    {" · "}
                    {new Intl.DateTimeFormat(loc, { day: "numeric", month: "short", timeZone: WINDHOEK }).format(
                      new Date(order.createdAt),
                    )}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-1.5 sm:contents">
                  <OrderStatusPill status={order.status} />
                  <span className="text-[15px] font-semibold tracking-[-0.02em] tabular-nums sm:w-24 sm:text-right sm:text-[15.5px]">
                    {format(order.total)}
                  </span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/* ───────────────────────────────── creator hub ───────────────────────────────── */

function CreatorCard({ creator }: { creator: CreatorDashboard | null | undefined }) {
  const { t } = useLocale();
  // One timestamp per render pass keeps the chart and the headline number consistent.
  const [now] = useState(() => Date.now());

  const earnings = useMemo(() => (creator ? creatorEarnings(creator, now) : null), [creator, now]);

  const head = (right?: ReactNode) => (
    <div className="flex items-center gap-2.5">
      <Chip>
        <Link2 />
      </Chip>
      <h2 className="text-[16.5px] font-semibold tracking-[-0.02em]">{t("account.creatorHub")}</h2>
      {right ? <span className="ml-auto">{right}</span> : null}
    </div>
  );

  if (creator === undefined) {
    return (
      <section className={cn(CARD, "flex flex-col p-7")}>
        {head()}
        <Skeleton className="mt-5 h-[46px] w-full" />
        <Skeleton className="mt-5 h-24 w-full" />
        <Skeleton className="mt-auto h-12 w-full" />
      </section>
    );
  }

  if (creator === null || !earnings) {
    return (
      <section className={cn(CARD, "flex flex-col p-7")}>
        {head()}
        <p className="mt-6 text-[19px] font-semibold leading-tight tracking-[-0.03em]">
          {t("dash.creatorCtaTitle", { rate: CREATOR_DEFAULT_RATE })}
        </p>
        <p className="mb-6 mt-2 text-[14px] leading-6 text-[#727772]">{t("dash.creatorCtaBody")}</p>
        <Link
          href="/account/creator"
          className="mt-auto inline-flex h-11 items-center justify-center gap-2 self-start rounded-full bg-black px-5 text-[14.5px] font-semibold text-white"
        >
          {t("dash.creatorCtaButton")}
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </section>
    );
  }

  const link = creatorLink(browserOrigin(), creator.slug);
  const shown = link.replace(/^https?:\/\//, "");
  const slugAt = shown.lastIndexOf("/") + 1;
  const trend =
    earnings.previous > 0 ? Math.round(((earnings.current - earnings.previous) / earnings.previous) * 100) : null;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success(t("creator.copied"));
    } catch {
      toast.error(link);
    }
  }

  return (
    <section className={cn(CARD, "flex flex-col overflow-hidden p-7")}>
      {head(
        <SoftPill tone={creator.active ? "green" : "gray"}>
          {creator.active ? t("account.creatorActive") : t("account.creatorPaused")}
        </SoftPill>,
      )}

      <div className="mt-4 flex h-[46px] items-center gap-2.5 rounded-[15px] bg-[#f4f5f2] pl-4 pr-1.5 text-sm text-[#3a3e3a]">
        <span className="min-w-0 truncate">
          {shown.slice(0, slugAt)}
          <b className="font-semibold text-black">{shown.slice(slugAt)}</b>
        </span>
        <button
          type="button"
          onClick={() => void copy()}
          className="ml-auto inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-[11px] bg-white px-3 text-[13px] font-semibold shadow-[0_1px_2px_rgba(14,20,14,0.06),0_8px_20px_-6px_rgba(14,20,14,0.14)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/70"
        >
          <Copy className="h-3.5 w-3.5" aria-hidden />
          {t("dash.copy")}
        </button>
      </div>

      <div className="mt-[18px] flex items-end justify-between gap-3">
        <div>
          <small className="block text-[13px] text-[#727772]">{t("dash.creatorLast30")}</small>
          <b className="mt-1 block text-[38px] font-semibold leading-[1.05] tracking-[-0.045em] tabular-nums">
            {formatPrice(earnings.current)}
          </b>
        </div>
        {trend !== null && trend !== 0 ? (
          <span
            className={cn(
              "inline-flex h-[26px] shrink-0 items-center gap-1 rounded-full pl-2 pr-2.5 text-[12.5px] font-semibold",
              trend > 0 ? "bg-[#e8f6df] text-[#1f5a0b]" : "bg-[#eceeea] text-[#3a3e3a]",
            )}
          >
            <ArrowUpRight className={cn("h-3.5 w-3.5", trend < 0 && "rotate-90")} strokeWidth={2.2} aria-hidden />
            {t("dash.creatorVsLast", { pct: Math.abs(trend) })}
          </span>
        ) : null}
      </div>

      <Sparkline values={earnings.series} />

      <dl className="mt-auto grid grid-cols-3 border-t border-black/[0.07] pt-3.5">
        {[
          [t("dash.creatorClicks"), String(creator.clicks30d)],
          [t("dash.creatorSales"), String(creator.orders)],
          [t("dash.creatorCommission"), `${creator.rate}%`],
        ].map(([label, value], i) => (
          <div key={label} className={cn("min-w-0", i > 0 && "border-l border-black/[0.07] pl-4")}>
            <dt className="truncate text-[12.5px] text-[#727772]">{label}</dt>
            <dd className="text-lg font-semibold tracking-[-0.03em] tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/* ───────────────────────────────────── page ───────────────────────────────────── */

export default function AccountPage() {
  const user = useAuth((s) => s.user);
  const orders = useOrders((s) => s.orders);
  const syncRemote = useOrders((s) => s.syncRemote);
  const creator = useCreatorDashboard();
  const { t, market, setMarket } = useLocale();
  const [laybys, setLaybys] = useState<LaybySummary[] | null>(null);

  useEffect(() => {
    void syncRemote();
  }, [syncRemote]);

  useEffect(() => {
    if (!user || !isSupabaseConfigured()) return;
    let cancelled = false;
    void createClient()
      .from("laybys")
      .select("id, status, total, paid, opened_at, final_due_at, last_payment_at")
      .order("opened_at", { ascending: false })
      .then(
        ({ data }) => {
          if (!cancelled) setLaybys(data ?? []);
        },
        () => {
          if (!cancelled) setLaybys([]);
        },
      );
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (!user) {
    return (
      <div className="page-shell py-10 sm:py-14">
        <div className="mx-auto w-full min-w-0 max-w-lg">
          <h1 className="text-2xl font-medium leading-tight text-black">{t("account.title")}</h1>
          <p className="mt-3 text-sm leading-6 text-neutral-600">{t("account.signInHint")}</p>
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

  const inProgress = orders.filter((o) => ACTIVE_STATUSES.includes(o.status));
  const activeOrder = inProgress[0];
  const activeLayby = (laybys ?? []).find((l) => {
    const s = laybyState(l);
    return s === "active" || s === "overdue";
  });

  const hour = new Date().getHours();
  const firstName = displayName(user).trim().split(/\s+/)[0] ?? "";
  const greeting = t(hour < 12 ? "dash.greetMorning" : hour < 18 ? "dash.greetAfternoon" : "dash.greetEvening", {
    name: firstName,
  });
  const loc = market === "eu" ? "fr-FR" : "en-GB";
  const today = new Intl.DateTimeFormat(loc, { weekday: "long", day: "numeric", month: "long" }).format(new Date());

  const nextLaybyDue = activeLayby
    ? new Intl.DateTimeFormat(loc, { day: "numeric", month: "short", timeZone: WINDHOEK }).format(
        laybyOverview(activeLayby).nextDate,
      )
    : null;
  const lede = [
    inProgress.length === 1
      ? t("dash.ledeOrder1")
      : inProgress.length > 1
        ? t("dash.ledeOrderN", { n: inProgress.length })
        : "",
    nextLaybyDue ? t("dash.ledeLayby", { date: nextLaybyDue }) : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <AccountFrame
      section="account"
      laybysCount={laybys?.length}
    >
      <div className="flex min-w-0 flex-col gap-6 sm:gap-7">
        <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.09em] text-[#727772]">{today}</p>
            <h1 className="mt-2 text-[31px] font-semibold leading-[1.04] tracking-[-0.04em] text-black sm:text-[46px]">
              {greeting}
            </h1>
            <p className="mt-2.5 text-[15px] leading-6 tracking-[-0.014em] text-[#727772] sm:text-[17px]">
              <Rich text={lede || t("dash.ledeNone")} />
            </p>
          </div>
          <div className="hidden items-center gap-2.5 sm:flex">
            <a
              href="#account-settings"
              aria-label={t("dash.notifSettings")}
              className="grid h-11 w-11 place-items-center rounded-full bg-white shadow-[0_1px_2px_rgba(14,20,14,0.06),0_8px_20px_-6px_rgba(14,20,14,0.14)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/70"
            >
              <Bell className="h-5 w-5" strokeWidth={1.7} aria-hidden />
            </a>
            <Link
              href="/catalog"
              className="inline-flex h-11 items-center gap-2 rounded-full bg-black px-5 text-[14.5px] font-semibold text-white shadow-[0_1px_2px_rgba(0,0,0,0.2),0_8px_18px_-8px_rgba(0,0,0,0.45)]"
            >
              {t("dash.continueShopping")}
              <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
        </header>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-12">
          <div className="@container md:col-span-2 xl:col-span-8 [&>section]:h-full">
            <Hero order={activeOrder} hasOrders={orders.length > 0} />
          </div>
          <div className="xl:col-span-4 [&>section]:h-full">
            <LaybyCard laybys={laybys} />
          </div>
          <div className="xl:order-2 xl:col-span-5 [&>section]:h-full">
            <CreatorCard creator={creator} />
          </div>
          <div className="md:col-span-2 xl:order-1 xl:col-span-7 [&>section]:h-full">
            <RecentOrders orders={orders} />
          </div>

          <section id="account-settings" className={cn(CARD, "scroll-mt-28 overflow-hidden md:col-span-2 xl:order-3 xl:col-span-12")}>
            <div className="grid grid-cols-1 divide-y divide-black/[0.07] md:grid-cols-3 md:divide-x md:divide-y-0">
              <PushToggle />

              <SettingCell
                icon={<Globe />}
                title={t("dash.language")}
                hint={t("dash.languageHint")}
                control={
                  <div role="group" aria-label={t("dash.language")} className="inline-flex rounded-full bg-[#eceeea] p-[3px]">
                    {MARKETS.map((id) => (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={market === id}
                        onClick={() => setMarket(id, "manual")}
                        className={cn(
                          "rounded-full px-3.5 py-1.5 text-[13.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/70",
                          market === id ? "bg-white text-black shadow-[0_1px_3px_rgba(0,0,0,0.12)]" : "text-[#727772]",
                        )}
                      >
                        {id === "na" ? "English" : "Français"}
                      </button>
                    ))}
                  </div>
                }
              />

              <SettingCell
                danger
                icon={<Trash2 />}
                title={t("dash.deleteTitle")}
                hint={t("account.accountDataHint")}
                control={
                  <Link
                    href="/account/delete"
                    className="inline-flex h-9 items-center rounded-full bg-[#fdebed] px-4 text-[13.5px] font-semibold text-[#c8283a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#c8283a]/50"
                  >
                    {t("dash.delete")}
                  </Link>
                }
              />
            </div>
          </section>
        </div>
      </div>
    </AccountFrame>
  );
}
