"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRight, Wallet } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { CARD, EmptyCard, LaybyRing, PageHeader, Segments, SkeletonCard } from "@/components/account-ui";
import { LaybyStatusPill } from "@/components/layby-bits";
import { useLocale } from "@/components/locale-provider";
import type { Database } from "@/lib/database.types";
import { formatPrice } from "@/lib/format";
import { LAYBY, laybyState } from "@/lib/layby";
import { laybyOverview } from "@/lib/layby-view";
import { useAuth } from "@/lib/stores/auth";
import { createClient } from "@/lib/supabase/client";

type Layby = Database["public"]["Tables"]["laybys"]["Row"];

function LaybyCard({ layby }: { layby: Layby }) {
  const { t, market } = useLocale();
  const day = (d: Date) =>
    new Intl.DateTimeFormat(market === "eu" ? "fr-FR" : "en-GB", {
      day: "numeric",
      month: "short",
      timeZone: "Africa/Windhoek",
    }).format(d);
  const state = laybyState(layby);
  const open = state === "active" || state === "overdue";
  const { total, pct, steps, balance, nextDate } = laybyOverview(layby);
  const label = { deposit: "dash.laybyDeposit", instalment: "dash.laybyInstalment", final: "dash.laybyFinal" } as const;

  return (
    <li>
      <Link
        href={`/account/laybys/${layby.id}`}
        className={`${CARD} group block p-6 transition-shadow hover:shadow-[0_0_0_1px_rgba(14,20,14,0.06),0_16px_40px_-12px_rgba(14,20,14,0.16)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/70 sm:p-7`}
      >
        <div className="flex items-center gap-3">
          <span className="font-mono text-sm font-semibold">{layby.id}</span>
          <LaybyStatusPill layby={layby} />
          <ArrowRight
            className="ml-auto h-5 w-5 text-[#a4a9a3] transition-transform group-hover:translate-x-0.5 group-hover:text-black"
            aria-hidden
          />
        </div>

        <div className="mt-5 flex items-center gap-5">
          <LaybyRing pct={pct} label={t("dash.laybyPaid")} size={96} />
          <div className="min-w-0">
            <small className="block text-[13px] text-[#727772]">{t("dash.laybyRemaining")}</small>
            <b className="mt-0.5 block text-[26px] font-semibold leading-[1.1] tracking-[-0.035em] tabular-nums">
              {formatPrice(balance)}
            </b>
            <span className="text-[13px] text-[#727772]">{t("dash.laybyOf", { total: formatPrice(total) })}</span>
          </div>
        </div>

        <div className="mt-6">
          <Segments states={steps.map((s) => (s.done ? "done" : "todo"))} />
          <ol className="mt-2.5 grid grid-cols-4 gap-1.5 text-xs leading-[1.3] text-[#727772]">
            {steps.map((s, i) => (
              <li key={i} className="min-w-0">
                <b className="block truncate text-[12.5px] font-semibold text-black">{t(label[s.kind])}</b>
                {day(s.date)}
              </li>
            ))}
          </ol>
        </div>

        {open ? (
          <p className="mt-5 rounded-[16px] bg-[#f4f5f2] px-4 py-3 text-[13px] text-[#727772]">
            {t("dash.laybyNext", { date: day(nextDate) })}
          </p>
        ) : null}
      </Link>
    </li>
  );
}

export default function AccountLaybysPage() {
  const user = useAuth((s) => s.user);
  const { t } = useLocale();
  const [rows, setRows] = useState<Layby[] | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void createClient()
      .from("laybys")
      .select("*")
      .order("opened_at", { ascending: false })
      .then(({ data }) => {
        if (!cancelled) setRows(data ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (!user) {
    return (
      <div className="page-shell py-10">
        <p className="text-sm text-neutral-600">{t("account.signInHint")}</p>
        <Link
          href="/login?next=/account/laybys"
          className="mt-6 inline-flex h-11 items-center rounded-full bg-black px-6 text-sm font-semibold text-white"
        >
          {t("nav.signIn")}
        </Link>
      </div>
    );
  }

  return (
    <AccountFrame
      section="laybys"
      laybysCount={rows?.length}
    >
      <div className="flex min-w-0 flex-col gap-6 sm:gap-7">
        <PageHeader title={t("layby.pageTitle")} subtitle={t("dash.laybysSubtitle")} />

        {rows === null ? (
          <SkeletonCard lines={3} />
        ) : rows.length === 0 ? (
          <EmptyCard
            icon={<Wallet />}
            title={t("dash.laybyEmptyTitle")}
            body={t("layby.none", { min: formatPrice(LAYBY.MIN_ORDER) })}
            href="/catalog"
            cta={t("common.browseCatalog")}
          />
        ) : (
          <ul className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            {rows.map((l) => (
              <LaybyCard key={l.id} layby={l} />
            ))}
          </ul>
        )}
      </div>
    </AccountFrame>
  );
}
