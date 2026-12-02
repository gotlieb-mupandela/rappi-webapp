"use client";

import Link from "next/link";
import { Copy, Share2 } from "lucide-react";
import { toast } from "sonner";
import { AccountFrame } from "@/components/account-frame";
import { useT } from "@/components/locale-provider";
import { Button } from "@/components/ui/button";
import { useCreatorDashboard } from "@/lib/creator-dashboard";
import { CREATOR_COOKIE_DAYS, CREATOR_HOLD_DAYS, browserOrigin, creatorLink } from "@/lib/creators";
import { formatChargeNad } from "@/lib/format";
import { useAuth } from "@/lib/stores/auth";
import { cn } from "@/lib/utils";

const day = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—";

const STATUS_CLASS = {
  pending: "bg-[rgba(232,163,23,0.16)] text-[var(--warn)]",
  approved: "bg-[var(--ok-muted)] text-[var(--ok)]",
  paid: "bg-[var(--ok)] text-white",
  void: "bg-neutral-100 text-neutral-500",
} as const;

const STATUS_KEY = {
  pending: "creator.statusPending",
  approved: "creator.statusApproved",
  paid: "creator.statusPaid",
  void: "creator.statusVoid",
} as const;

export default function CreatorDashboardPage() {
  const user = useAuth((s) => s.user);
  const t = useT();
  const data = useCreatorDashboard({ fresh: true });

  if (!user) {
    return (
      <div className="page-shell py-10">
        <p className="text-sm text-neutral-600">{t("account.signInHint")}</p>
        <Button asChild className="mt-6">
          <Link href="/login?next=/account/creator">{t("nav.signIn")}</Link>
        </Button>
      </div>
    );
  }

  // Only rendered once the dashboard has loaded in the browser, so window is available.
  const link = data ? creatorLink(browserOrigin(), data.slug) : "";
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success(t("creator.copied"));
    } catch {
      toast.error(link);
    }
  }

  async function share() {
    try {
      await navigator.share({ title: "Rappi Sports Hub", text: t("creator.shareText"), url: link });
    } catch {
      // Closed the share sheet.
    }
  }

  return (
    <AccountFrame
      section="creator"
      crumbs={[
        { href: "/", label: t("common.home") },
        { href: "/account", label: t("account.myAccount") },
        { label: t("creator.pageTitle") },
      ]}
    >
      <h1 className="font-[family-name:var(--font-oswald)] text-3xl uppercase">{t("creator.pageTitle")}</h1>

      {data === undefined ? (
        <p className="mt-6 text-sm text-neutral-500">…</p>
      ) : data === null ? (
        <p className="mt-6 max-w-lg text-sm leading-6 text-neutral-600">{t("creator.notCreator")}</p>
      ) : (
        <div className="mt-6 flex min-w-0 flex-col gap-6">
          {!data.active ? (
            <p className="border border-[var(--warn)]/40 bg-[rgba(232,163,23,0.08)] px-4 py-3 text-sm text-neutral-700">
              {t("creator.paused")}
            </p>
          ) : null}

          <section className="border border-black/10 bg-white px-4 py-4 sm:px-5">
            <h2 className="text-xs uppercase tracking-wider text-neutral-500">{t("creator.yourLink")}</h2>
            <p className="mt-2 break-all text-lg font-semibold text-black">{link}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="button" onClick={() => void copy()}>
                <Copy className="h-4 w-4" aria-hidden />
                {t("creator.copy")}
              </Button>
              {canShare ? (
                <Button type="button" variant="outline" onClick={() => void share()}>
                  <Share2 className="h-4 w-4" aria-hidden />
                  {t("creator.share")}
                </Button>
              ) : null}
            </div>
            <p className="mt-4 text-sm leading-6 text-neutral-600">
              {t("creator.linkHint", { days: CREATOR_COOKIE_DAYS, rate: Number(data.rate) })}
            </p>
            <p className="mt-2 break-all text-xs leading-5 text-neutral-500">
              {t("creator.productHint", { example: `${link}?to=/product/…` })}
            </p>
          </section>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            <Stat label={t("creator.clicks")} value={String(data.clicks)} hint={t("creator.clicks30d", { n: data.clicks30d })} />
            <Stat label={t("creator.orders")} value={String(data.orders)} />
            <Stat
              label={t("creator.pending")}
              value={formatChargeNad(data.pending)}
              hint={t("creator.pendingHint", { days: CREATOR_HOLD_DAYS })}
            />
            <Stat label={t("creator.approved")} value={formatChargeNad(data.approved)} hint={t("creator.approvedHint")} strong />
            <Stat label={t("creator.paid")} value={formatChargeNad(data.paid)} />
          </div>

          <section>
            <h2 className="text-sm font-semibold text-black">{t("creator.sales")}</h2>
            {data.sales.length === 0 ? (
              <p className="mt-2 text-sm text-neutral-600">{t("creator.noSales")}</p>
            ) : (
              <ul className="mt-3 divide-y divide-black/10 border-y border-black/10">
                {data.sales.map((s, i) => (
                  <li key={`${s.created_at}-${i}`} className="flex items-start gap-3 py-3 text-sm">
                    <span className="min-w-0 flex-1">
                      <span className="block text-black">{day(s.created_at)}</span>
                      <span className="block text-xs text-neutral-500">
                        {t("creator.colSale")} {formatChargeNad(Number(s.base_amount))}
                        {s.is_layby ? ` · ${t("creator.layby")}` : ""}
                      </span>
                    </span>
                    <span className="text-right">
                      <span className={cn("inline-block rounded px-1.5 py-0.5 text-xs font-medium", STATUS_CLASS[s.status] ?? STATUS_CLASS.pending)}>
                        {t(STATUS_KEY[s.status] ?? STATUS_KEY.pending)}
                      </span>
                      {s.status === "pending" ? (
                        <span className="mt-1 block text-xs text-neutral-500">
                          {s.available_at ? t("creator.payableFrom", { date: day(s.available_at) }) : t("creator.whenLaybyPaid")}
                        </span>
                      ) : null}
                    </span>
                    <span
                      className={cn(
                        "w-24 shrink-0 text-right font-semibold tabular-nums",
                        s.status === "void" ? "text-neutral-400 line-through" : "text-black",
                      )}
                    >
                      {formatChargeNad(Number(s.amount))}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {data.payouts.length ? (
            <section>
              <h2 className="text-sm font-semibold text-black">{t("creator.payouts")}</h2>
              <ul className="mt-3 divide-y divide-black/10 border-y border-black/10">
                {data.payouts.map((p, i) => (
                  <li key={`${p.created_at}-${i}`} className="flex justify-between gap-3 py-3 text-sm">
                    <span className="min-w-0">
                      {day(p.created_at)}
                      {p.reference ? <span className="text-neutral-500"> · {p.reference}</span> : null}
                    </span>
                    <span className="font-semibold tabular-nums">{formatChargeNad(Number(p.amount))}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      )}
    </AccountFrame>
  );
}

function Stat({ label, value, hint, strong }: { label: string; value: string; hint?: string; strong?: boolean }) {
  return (
    <div className={cn("min-w-0 border bg-white px-4 py-3", strong ? "border-[var(--accent)]" : "border-black/10")}>
      <div className="text-xs text-neutral-500">{label}</div>
      <div className="mt-1 font-[family-name:var(--font-oswald)] text-2xl tabular-nums text-black">{value}</div>
      {hint ? <div className="mt-1 text-xs leading-4 text-neutral-500">{hint}</div> : null}
    </div>
  );
}
