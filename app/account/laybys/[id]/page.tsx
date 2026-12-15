"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AccountFrame } from "@/components/account-frame";
import { CARD, LaybyRing, PageHeader, Segments, SkeletonCard } from "@/components/account-ui";
import { LaybyStatusPill } from "@/components/layby-bits";
import { useLocale } from "@/components/locale-provider";
import { sizeDisplayLabel } from "@/lib/product-stock";
import { OrderThumb } from "@/components/order-thumb";
import type { Database } from "@/lib/database.types";
import { formatPrice } from "@/lib/format";
import { laybyBalance, laybyPaymentLimits, laybySuggested } from "@/lib/layby";
import { laybyOverview } from "@/lib/layby-view";
import { useAuth } from "@/lib/stores/auth";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type Layby = Database["public"]["Tables"]["laybys"]["Row"];
type Pay = Database["public"]["Tables"]["layby_payments"]["Row"];
type Item = { code: string; name: string; size: string; qty: number; unit_price: number };


export default function AccountLaybyPage() {
  const { id } = useParams<{ id: string }>();
  const user = useAuth((s) => s.user);
  const { t, market } = useLocale();
  const loc = market === "eu" ? "fr-FR" : "en-GB";
  const day = (iso: string | Date, year = true) =>
    new Intl.DateTimeFormat(loc, { day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}), timeZone: "Africa/Windhoek" }).format(
      new Date(iso),
    );
  const [layby, setLayby] = useState<Layby | null | undefined>(undefined);
  const [payments, setPayments] = useState<Pay[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [amount, setAmount] = useState("");
  const [paying, setPaying] = useState(false);

  useEffect(() => {
    if (!user || !id) return;
    let cancelled = false;
    const sb = createClient();
    void (async () => {
      const { data: l } = await sb.from("laybys").select("*").eq("id", String(id).toUpperCase()).maybeSingle();
      if (cancelled) return;
      setLayby(l ?? null);
      if (!l) return;
      const [{ data: p }, { data: it }] = await Promise.all([
        sb.from("layby_payments").select("*").eq("layby_id", l.id).order("created_at"),
        sb.from("order_items").select("code, name, size, qty, unit_price").eq("order_id", l.order_id),
      ]);
      if (cancelled) return;
      setPayments(p ?? []);
      setItems((it ?? []).map((i) => ({ ...i, unit_price: Number(i.unit_price) })));
      if (l.status === "active") setAmount(laybySuggested(l).toFixed(2));
    })();
    return () => {
      cancelled = true;
    };
  }, [user, id]);

  async function pay() {
    if (!layby) return;
    setPaying(true);
    try {
      const res = await fetch(`/api/layby/${layby.id}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amount: Number(amount) }),
      });
      const data = (await res.json()) as { paymentUrl?: string; error?: string };
      if (!res.ok || !data.paymentUrl) {
        toast.error(data.error ?? "Could not start the payment.");
        return;
      }
      window.location.href = data.paymentUrl;
    } catch {
      toast.error("Could not start the payment.");
    } finally {
      setPaying(false);
    }
  }

  if (!user) {
    return (
      <div className="page-shell py-10">
        <Link
          href={`/login?next=/account/laybys/${id}`}
          className="inline-flex h-11 items-center rounded-full bg-black px-6 text-sm font-semibold text-white"
        >
          {t("nav.signIn")}
        </Link>
      </div>
    );
  }

  const back = { href: "/account/laybys", label: t("layby.pageTitle") };
  if (layby === undefined) {
    return (
      <AccountFrame section="laybys">
        <SkeletonCard lines={3} />
      </AccountFrame>
    );
  }
  if (layby === null) {
    return (
      <AccountFrame section="laybys">
        <PageHeader back={back} title={t("dash.laybyNotFound")} />
      </AccountFrame>
    );
  }

  const balance = laybyBalance(layby);
  const limits = laybyPaymentLimits(layby);
  const value = Number(amount);
  const valid = Number.isFinite(value) && value >= limits.min && value <= limits.max;
  const { total, pct, steps } = laybyOverview(layby);
  const stepLabel = { deposit: "dash.laybyDeposit", instalment: "dash.laybyInstalment", final: "dash.laybyFinal" } as const;
  const chips = [limits.min, laybySuggested(layby), balance].filter((v, i, a) => v > 0 && a.indexOf(v) === i);

  return (
    <AccountFrame section="laybys">
      <div className="flex min-w-0 flex-col gap-6 sm:gap-7">
        <PageHeader
          back={back}
          title={<span className="font-mono tracking-[-0.03em]">{layby.id}</span>}
          subtitle={`${t("layby.openedOn", { date: day(layby.opened_at) })} · ${t("layby.payByDate", { date: day(layby.final_due_at) })}`}
          actions={<LaybyStatusPill layby={layby} />}
        />

        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <section className={cn(CARD, "p-6 sm:p-8 xl:col-span-7")}>
            <div className="flex flex-wrap items-center gap-6">
              <LaybyRing pct={pct} label={t("dash.laybyPaid")} />
              <div className="min-w-0">
                <small className="block text-[13px] text-[#727772]">{t("dash.laybyRemaining")}</small>
                <b className="mt-0.5 block text-[34px] font-semibold leading-[1.1] tracking-[-0.04em] tabular-nums">
                  {formatPrice(balance)}
                </b>
                <span className="text-[13px] text-[#727772]">
                  {t("layby.paidOf", { paid: formatPrice(Number(layby.paid)), total: formatPrice(total) })}
                </span>
              </div>
            </div>
            <div className="mt-7">
              <Segments states={steps.map((s) => (s.done ? "done" : "todo"))} />
              <ol className="mt-2.5 grid grid-cols-4 gap-1.5 text-xs leading-[1.3] text-[#727772]">
                {steps.map((s, i) => (
                  <li key={i} className="min-w-0">
                    <b className="block truncate text-[12.5px] font-semibold text-black">{t(stepLabel[s.kind])}</b>
                    {day(s.date, false)}
                  </li>
                ))}
              </ol>
            </div>
          </section>

          <div className="xl:col-span-5">
            {layby.status === "active" ? (
              <section className={cn(CARD, "h-full p-6 sm:p-8")}>
                <h2 className="text-[16.5px] font-semibold tracking-[-0.02em]">{t("layby.payNow")}</h2>
                <p className="mt-1 text-[13px] leading-5 text-[#727772]">
                  {t("layby.suggested", { amount: formatPrice(laybySuggested(layby)) })} ·{" "}
                  {t("layby.minMax", { min: formatPrice(limits.min), max: formatPrice(limits.max) })}
                </p>
                <label className="mt-5 flex h-14 items-center gap-2 rounded-full bg-[#f4f5f2] px-5 focus-within:ring-2 focus-within:ring-[var(--accent)]/70">
                  <span className="text-lg font-semibold text-[#727772]">N$</span>
                  <input
                    inputMode="decimal"
                    aria-label={t("layby.amount")}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
                    className="min-w-0 flex-1 bg-transparent text-xl font-semibold tabular-nums tracking-[-0.02em] outline-none"
                  />
                </label>
                <div className="mt-3 flex flex-wrap gap-2">
                  {chips.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setAmount(v.toFixed(2))}
                      className="rounded-full bg-[#eceeea] px-3.5 py-1.5 text-[13px] font-semibold tabular-nums text-[#3a3e3a] transition-colors hover:bg-[#e3e6e1]"
                    >
                      {formatPrice(v)}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => void pay()}
                  disabled={!valid || paying}
                  className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-full bg-black px-6 text-[15px] font-semibold text-white transition-opacity disabled:opacity-40"
                >
                  {paying ? t("layby.paying") : t("layby.pay", { amount: valid ? formatPrice(value) : "" })}
                </button>
              </section>
            ) : layby.status === "paid" ? (
              <p className={cn(CARD, "h-full bg-[#e8f6df] p-6 text-[15px] font-medium text-[#1f5a0b] shadow-none sm:p-8")}>
                {t("layby.paidDone")}
              </p>
            ) : (
              <p className={cn(CARD, "h-full p-6 text-[15px] leading-6 text-[#3a3e3a] sm:p-8")}>
                {t("layby.cancelledInfo", {
                  fee: formatPrice(Number(layby.cancel_fee ?? 0)),
                  refund: formatPrice(Number(layby.refund_amount ?? 0)),
                })}
              </p>
            )}
          </div>

          <section className={cn(CARD, "p-6 sm:p-8 xl:col-span-7")}>
            <h2 className="text-[16.5px] font-semibold tracking-[-0.02em]">{t("layby.items")}</h2>
            <ul className="mt-3 divide-y divide-black/[0.07]">
              {items.map((i) => (
                <li key={`${i.code}-${i.size}`} className="flex items-center gap-4 py-3">
                  <OrderThumb code={i.code} alt={i.name} sizes="56px" className="h-14 w-14 shrink-0 rounded-2xl ring-1 ring-inset ring-black/5" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold tracking-[-0.015em]">
                      {i.name.replace(/\s*·\s*[\w.-]+$/, "")}
                    </span>
                    <span className="block text-[13px] text-[#727772]">
                      {i.code} · {sizeDisplayLabel(i.size, undefined, market)} · ×{i.qty}
                    </span>
                  </span>
                  <span className="shrink-0 text-[15px] font-semibold tabular-nums">{formatPrice(i.unit_price * i.qty)}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className={cn(CARD, "p-6 sm:p-8 xl:col-span-5")}>
            <h2 className="text-[16.5px] font-semibold tracking-[-0.02em]">{t("layby.history")}</h2>
            <ul className="mt-3 divide-y divide-black/[0.07]">
              {payments.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-4 py-3 text-sm">
                  <span className="min-w-0">
                    <span className="block font-medium text-black">
                      {p.kind === "deposit" ? t("layby.deposit") : t("layby.payment")}
                    </span>
                    <span className="block text-[13px] text-[#727772]">
                      {day(p.created_at)} · {p.method}
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{formatPrice(Number(p.amount))}</span>
                </li>
              ))}
            </ul>
            <a
              href={`/api/layby/${layby.id}/pdf`}
              target="_blank"
              rel="noreferrer"
              className="mt-5 inline-flex h-10 items-center rounded-full bg-[#eceeea] px-5 text-[13.5px] font-semibold text-black"
            >
              {t("layby.agreement")}
            </a>
            <p className="mt-4 text-xs leading-5 text-[#727772]">{t("layby.help")}</p>
          </section>
        </div>
      </div>
    </AccountFrame>
  );
}
