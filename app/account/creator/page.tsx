"use client";

import Link from "next/link";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { ArrowUpRight, Check, Copy, Pencil, Share2, X } from "lucide-react";
import { toast } from "sonner";
import { AccountFrame } from "@/components/account-frame";
import { CARD, PageHeader, SkeletonCard, SoftPill } from "@/components/account-ui";
import { Sparkline, creatorEarnings } from "@/components/creator-bits";
import { useLocale } from "@/components/locale-provider";
import { useCreatorDashboard, type CreatorDashboard } from "@/lib/creator-dashboard";
import {
  CREATOR_COOKIE_DAYS,
  CREATOR_DEFAULT_RATE,
  CREATOR_HOLD_DAYS,
  browserOrigin,
  creatorLink,
  isCreatorSlug,
} from "@/lib/creators";
import { formatChargeNad } from "@/lib/format";
import { useAuth } from "@/lib/stores/auth";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const STATUS_CLASS = {
  pending: "bg-[#fff1d6] text-[#8a5a00]",
  approved: "bg-[#e8f6df] text-[#1f5a0b]",
  paid: "bg-[#eceeea] text-[#3a3e3a]",
  void: "bg-[#eceeea] text-[#a4a9a3]",
} as const;

const STATUS_KEY = {
  pending: "creator.statusPending",
  approved: "creator.statusApproved",
  paid: "creator.statusPaid",
  void: "creator.statusVoid",
} as const;

const BTN_DARK =
  "inline-flex h-10 items-center gap-2 rounded-full bg-black px-5 text-[13.5px] font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/70 focus-visible:ring-offset-2";
const BTN_SOFT =
  "inline-flex h-10 items-center gap-2 rounded-full bg-[#eceeea] px-5 text-[13.5px] font-semibold text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/70 focus-visible:ring-offset-2";

export default function CreatorDashboardPage() {
  const user = useAuth((s) => s.user);
  const { t, market } = useLocale();
  const [version, setVersion] = useState(0);
  const [renaming, setRenaming] = useState(false);
  const [now] = useState(() => Date.now());
  const data = useCreatorDashboard({ fresh: true, version });
  const earnings = useMemo(() => (data ? creatorEarnings(data, now) : null), [data, now]);
  const day = (iso: string | null) =>
    iso
      ? new Intl.DateTimeFormat(market === "eu" ? "fr-FR" : "en-GB", {
          day: "numeric",
          month: "short",
          year: "numeric",
        }).format(new Date(iso))
      : "—";

  if (!user) {
    return (
      <div className="page-shell py-10">
        <p className="text-sm text-neutral-600">{t("account.signInHint")}</p>
        <Link
          href="/login?next=/account/creator"
          className="mt-6 inline-flex h-11 items-center rounded-full bg-black px-6 text-sm font-semibold text-white"
        >
          {t("nav.signIn")}
        </Link>
      </div>
    );
  }

  // Only rendered once the dashboard has loaded in the browser, so window is available.
  const link = data ? creatorLink(browserOrigin(), data.slug) : "";
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  // Older database: no codes yet.
  const codes = data?.codes ?? [];
  const codeUses = codes.reduce((n, c) => n + Number(c.uses), 0);
  const codeUses30d = codes.reduce((n, c) => n + Number(c.uses30d), 0);
  const trend =
    earnings && earnings.previous > 0
      ? Math.round(((earnings.current - earnings.previous) / earnings.previous) * 100)
      : null;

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
    >
      <div className="flex min-w-0 flex-col gap-6 sm:gap-7">
        <PageHeader
          title={t("creator.pageTitle")}
          subtitle={t("dash.creatorSubtitle")}
          actions={
            data ? (
              <SoftPill tone={data.active ? "green" : "gray"}>
                {data.active ? t("account.creatorActive") : t("account.creatorPaused")}
              </SoftPill>
            ) : null
          }
        />

        {data === undefined ? (
          <SkeletonCard lines={3} />
        ) : data === null || !earnings ? (
          <LinkNameForm mode="create" onDone={() => setVersion((v) => v + 1)} />
        ) : (
          <>
            {!data.active ? (
              <p className="rounded-[20px] bg-[#fff1d6] px-5 py-4 text-sm leading-6 text-[#8a5a00]">{t("creator.paused")}</p>
            ) : null}

            <div className={cn("grid grid-cols-1 gap-5", codes.length ? "xl:grid-cols-2" : "")}>
            {codes.map((c) => (
              <CodeCard key={c.code} code={c} canShare={canShare} />
            ))}
            <section className={cn(CARD, "p-6 sm:p-8")}>
              <h2 className="text-[13px] font-medium text-[#727772]">{t("creator.yourLink")}</h2>
              <p className="mt-2 break-all rounded-[15px] bg-[#f4f5f2] px-4 py-3.5 text-[17px] font-semibold tracking-[-0.015em] text-black">
                {link}
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" onClick={() => void copy()} className={BTN_DARK}>
                  <Copy className="h-4 w-4" aria-hidden />
                  {t("creator.copy")}
                </button>
                {canShare ? (
                  <button type="button" onClick={() => void share()} className={BTN_SOFT}>
                    <Share2 className="h-4 w-4" aria-hidden />
                    {t("creator.share")}
                  </button>
                ) : null}
                {!renaming ? (
                  <button type="button" onClick={() => setRenaming(true)} className={BTN_SOFT}>
                    <Pencil className="h-4 w-4" aria-hidden />
                    {t("creator.change")}
                  </button>
                ) : null}
              </div>
              {renaming ? (
                <LinkNameForm
                  mode="rename"
                  current={data.slug}
                  onDone={() => {
                    setRenaming(false);
                    setVersion((v) => v + 1);
                  }}
                  onCancel={() => setRenaming(false)}
                />
              ) : null}
              <p className="mt-5 text-sm leading-6 text-[#727772]">
                {t("creator.linkHint", { days: CREATOR_COOKIE_DAYS, rate: Number(data.rate) })}
              </p>
              <p className="mt-1.5 break-all text-xs leading-5 text-[#a4a9a3]">
                {t("creator.productHint", { example: `${link}?to=/product/…` })}
              </p>
            </section>
            </div>

            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              <section className={cn(CARD, "flex flex-col overflow-hidden p-6 sm:p-8 xl:col-span-7")}>
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <small className="block text-[13px] text-[#727772]">{t("dash.creatorLast30")}</small>
                    <b className="mt-1 block text-[40px] font-semibold leading-[1.05] tracking-[-0.045em] tabular-nums">
                      {formatChargeNad(earnings.current)}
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
                <Sparkline values={earnings.series} bleed="2rem" />
                <dl className={cn("mt-auto grid border-t border-black/[0.07] pt-4", codes.length ? "grid-cols-2 gap-y-4 sm:grid-cols-4" : "grid-cols-3")}>
                  {[
                    ...(codes.length ? [[t("creator.codeUses"), String(codeUses), t("creator.codeUses30d", { n: codeUses30d })]] : []),
                    [t("creator.clicks"), String(data.clicks), t("creator.clicks30d", { n: data.clicks30d })],
                    [t("creator.orders"), String(data.orders), ""],
                    [t("dash.creatorCommission"), `${Number(data.rate)}%`, ""],
                  ].map(([label, value, hint], i) => (
                    <div key={label} className={cn("min-w-0", i > 0 && "border-l border-black/[0.07] pl-4", codes.length && i === 2 && "max-sm:border-l-0 max-sm:pl-0")}>
                      <dt className="truncate text-[12.5px] text-[#727772]">{label}</dt>
                      <dd className="text-xl font-semibold tracking-[-0.03em] tabular-nums">{value}</dd>
                      {hint ? <p className="truncate text-xs text-[#a4a9a3]">{hint}</p> : null}
                    </div>
                  ))}
                </dl>
              </section>

              <section className={cn(CARD, "divide-y divide-black/[0.07] px-6 py-2 sm:px-8 xl:col-span-5")}>
                {[
                  [t("creator.approved"), data.approved, t("creator.approvedHint"), true],
                  [t("creator.pending"), data.pending, t("creator.pendingHint", { days: CREATOR_HOLD_DAYS }), false],
                  [t("creator.paid"), data.paid, "", false],
                ].map(([label, amount, hint, strong]) => (
                  <div key={String(label)} className="flex items-center justify-between gap-4 py-5">
                    <div className="min-w-0">
                      <p className="text-[15px] font-semibold tracking-[-0.015em]">{label}</p>
                      {hint ? <p className="mt-0.5 text-[13px] leading-5 text-[#727772]">{hint}</p> : null}
                    </div>
                    <b
                      className={cn(
                        "shrink-0 text-[24px] font-semibold tracking-[-0.035em] tabular-nums",
                        strong ? "text-[#2f7a12]" : "text-black",
                      )}
                    >
                      {formatChargeNad(Number(amount))}
                    </b>
                  </div>
                ))}
                <PayoutRequestBlock data={data} onDone={() => setVersion((v) => v + 1)} day={day} />
              </section>

              <section className={cn(CARD, "p-6 sm:p-8", data.payouts.length ? "xl:col-span-7" : "xl:col-span-12")}>
                <h2 className="text-[16.5px] font-semibold tracking-[-0.02em]">{t("creator.sales")}</h2>
                {data.sales.length === 0 ? (
                  <p className="mt-2 text-sm leading-6 text-[#727772]">{t("creator.noSales")}</p>
                ) : (
                  <ul className="mt-3 divide-y divide-black/[0.07]">
                    {data.sales.map((s, i) => (
                      <li key={`${s.created_at}-${i}`} className="flex items-center gap-3 py-3.5 text-sm">
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-1.5 font-medium text-black">
                            {day(s.created_at)}
                            {s.source ? (
                              <span
                                className={cn(
                                  "inline-flex h-5 items-center rounded-full px-2 text-[11px] font-bold",
                                  s.source === "code" ? "bg-[#e8f6df] text-[#1f5a0b]" : "bg-[#eceeea] text-[#3a3e3a]",
                                )}
                              >
                                {s.source === "code" ? t("creator.viaCode", { code: s.discount_code ?? "" }) : t("creator.viaLink")}
                              </span>
                            ) : null}
                          </span>
                          <span className="block text-[13px] text-[#727772]">
                            {t("creator.colSale")} {formatChargeNad(Number(s.base_amount))}
                            {s.source === "code" && Number(s.discount_amount) > 0
                              ? ` · ${t("creator.customerSaved", { amount: formatChargeNad(Number(s.discount_amount)) })}`
                              : ""}
                            {s.is_layby ? ` · ${t("creator.layby")}` : ""}
                          </span>
                        </span>
                        <span className="text-right">
                          <span
                            className={cn(
                              "inline-flex h-[24px] items-center rounded-full px-2.5 text-xs font-semibold",
                              STATUS_CLASS[s.status] ?? STATUS_CLASS.pending,
                            )}
                          >
                            {t(STATUS_KEY[s.status] ?? STATUS_KEY.pending)}
                          </span>
                          {s.status === "pending" ? (
                            <span className="mt-1 block text-xs text-[#727772]">
                              {s.available_at ? t("creator.payableFrom", { date: day(s.available_at) }) : t("creator.whenLaybyPaid")}
                            </span>
                          ) : null}
                        </span>
                        <span
                          className={cn(
                            "w-24 shrink-0 text-right text-[15px] font-semibold tabular-nums",
                            s.status === "void" ? "text-[#a4a9a3] line-through" : "text-black",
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
                <section className={cn(CARD, "p-6 sm:p-8 xl:col-span-5")}>
                  <h2 className="text-[16.5px] font-semibold tracking-[-0.02em]">{t("creator.payouts")}</h2>
                  <ul className="mt-3 divide-y divide-black/[0.07]">
                    {data.payouts.map((p, i) => (
                      <li key={`${p.created_at}-${i}`} className="flex items-center justify-between gap-3 py-3.5 text-sm">
                        <span className="min-w-0">
                          <span className="block font-medium">{day(p.created_at)}</span>
                          {p.reference ? <span className="block text-[13px] text-[#727772]">{p.reference}</span> : null}
                        </span>
                        <span className="font-semibold tabular-nums">{formatChargeNad(Number(p.amount))}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
          </>
        )}
      </div>
    </AccountFrame>
  );
}

type Availability = { slug: string; available: boolean };

/** Pick a link name: create the creator's first link, or change it (old links keep working). */
function LinkNameForm({
  mode,
  current = "",
  onDone,
  onCancel,
}: {
  mode: "create" | "rename";
  current?: string;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const { t } = useLocale();
  const [slug, setSlug] = useState(current);
  const [checked, setChecked] = useState<Availability | null>(null);
  const [busy, setBusy] = useState(false);
  const valid = isCreatorSlug(slug);
  const same = mode === "rename" && slug === current;

  // Ask the database whether the name is free, shortly after typing stops.
  useEffect(() => {
    if (!valid || same) return;
    let live = true;
    const timer = window.setTimeout(() => {
      void createClient()
        .rpc("creator_slug_available", { p_slug: slug })
        .then(({ data, error }) => {
          if (live && !error) setChecked({ slug, available: data === true });
        });
    }, 350);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [slug, valid, same]);

  const state = !slug
    ? "empty"
    : !valid
      ? "invalid"
      : same
        ? "same"
        : checked?.slug !== slug
          ? "checking"
          : checked.available
            ? "available"
            : "taken";

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (state !== "available" || busy) return;
    setBusy(true);
    const { error } = await createClient().rpc(mode === "create" ? "claim_creator_link" : "rename_my_creator_link", {
      p_slug: slug,
    });
    setBusy(false);
    if (!error) {
      toast.success(t(mode === "create" ? "creator.created" : "creator.renamed"));
      onDone();
      return;
    }
    if (error.code === "23505") {
      setChecked({ slug, available: false });
      toast.error(t("creator.taken"));
    } else if (error.code === "42501") {
      toast.error(t("creator.confirmEmail"));
    } else if (error.code === "P0002") {
      onDone();
    } else {
      toast.error(t("creator.createFailed"));
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className={cn(mode === "create" ? `${CARD} max-w-xl p-6 sm:p-9` : "mt-5 max-w-lg")}
    >
      {mode === "create" ? (
        <>
          <h2 className="text-[22px] font-semibold tracking-[-0.03em] text-black">{t("creator.getTitle")}</h2>
          <p className="mt-2 text-[14.5px] leading-6 text-[#727772]">{t("creator.getBody", { rate: CREATOR_DEFAULT_RATE })}</p>
        </>
      ) : null}
      <label className={cn("block", mode === "create" ? "mt-5" : "")}>
        <span className="text-[13px] font-medium text-[#727772]">{t(mode === "create" ? "creator.linkName" : "creator.newLinkName")}</span>
        <span className="mt-1.5 flex h-12 min-w-0 items-center gap-1 rounded-full bg-[#f4f5f2] px-5 focus-within:ring-2 focus-within:ring-[var(--accent)]/70">
          <span className="shrink-0 text-sm text-[#727772]">/r/</span>
          <input
            value={slug}
            onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 30))}
            placeholder="floyd"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus={mode === "rename"}
            aria-describedby="creator-slug-state"
            className="min-w-0 flex-1 bg-transparent text-[15px] font-semibold outline-none placeholder:font-normal placeholder:text-[#a4a9a3]"
          />
        </span>
      </label>
      <p
        id="creator-slug-state"
        aria-live="polite"
        className={cn(
          "mt-2 flex min-h-5 min-w-0 items-center gap-1 break-all text-sm",
          state === "available" ? "text-[#1f5a0b]" : state === "taken" || state === "invalid" ? "text-[var(--danger)]" : "text-neutral-500",
        )}
      >
        {state === "available" ? <Check className="h-4 w-4" aria-hidden /> : null}
        {state === "taken" ? <X className="h-4 w-4" aria-hidden /> : null}
        {state === "available"
          ? `${t("creator.available")}: ${creatorLink(browserOrigin(), slug).replace(/^https?:\/\//, "")}`
          : state === "taken"
            ? t("creator.taken")
            : state === "invalid"
              ? t("creator.invalid")
              : state === "checking"
                ? t("creator.checking")
                : state === "same"
                  ? t("creator.renameHint")
                  : t(mode === "create" ? "creator.linkNameHint" : "creator.renameHint")}
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={state !== "available" || busy}
          className="inline-flex h-11 items-center rounded-full bg-black px-6 text-[14.5px] font-semibold text-white transition-opacity disabled:opacity-40"
        >
          {busy ? t("creator.creating") : t(mode === "create" ? "creator.create" : "creator.saveLink")}
        </button>
        {onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex h-11 items-center rounded-full bg-[#eceeea] px-6 text-[14.5px] font-semibold text-black"
          >
            {t("creator.cancel")}
          </button>
        ) : null}
      </div>
    </form>
  );
}

/** One of the creator's discount codes: big code, copy, share. */
function CodeCard({ code, canShare }: { code: CreatorDashboard["codes"][number]; canShare: boolean }) {
  const { t } = useLocale();
  const pct = Number(code.discount);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code.code);
      toast.success(t("creator.codeCopied"));
    } catch {
      toast.error(code.code);
    }
  }

  async function share() {
    try {
      await navigator.share({
        title: "Rappi Sports Hub",
        text: t("creator.codeShareText", { code: code.code, pct }),
        url: browserOrigin(),
      });
    } catch {
      // Closed the share sheet.
    }
  }

  return (
    <section className={cn(CARD, "p-6 sm:p-8")}>
      <h2 className="text-[13px] font-medium text-[#727772]">{t("creator.yourCode")}</h2>
      <div
        className={cn(
          "mt-2 flex flex-wrap items-center justify-between gap-2 rounded-[18px] px-5 py-4",
          code.active ? "bg-[#0e140e] text-white" : "bg-[#eceeea] text-[#a4a9a3]",
        )}
      >
        <b className="text-[26px] font-bold tracking-[0.08em]">{code.code}</b>
        <span className={cn("text-[13px] font-semibold", code.active ? "text-[#b9e59c]" : "")}>{t("creator.codeOff", { pct })}</span>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={() => void copy()} className={BTN_DARK}>
          <Copy className="h-4 w-4" aria-hidden />
          {t("creator.copyCode")}
        </button>
        {canShare ? (
          <button type="button" onClick={() => void share()} className={BTN_SOFT}>
            <Share2 className="h-4 w-4" aria-hidden />
            {t("creator.share")}
          </button>
        ) : null}
      </div>
      <p className="mt-5 text-sm leading-6 text-[#727772]">
        {code.active ? t("creator.codeHint", { code: code.code, pct, rate: Number(code.rate) }) : t("creator.codeSwitchedOff")}
      </p>
    </section>
  );
}

/** Ask to be paid what is owed, or see the open request. */
function PayoutRequestBlock({
  data,
  onDone,
  day,
}: {
  data: CreatorDashboard;
  onDone: () => void;
  day: (iso: string | null) => string;
}) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  const [details, setDetails] = useState(data.payoutDetails ?? "");
  const [busy, setBusy] = useState(false);
  const request = data.request ?? null;
  const owed = Number(data.approved);

  async function send(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/creator/payout-request", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ payoutDetails: details }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        toast.error(body.error || t("creator.requestFailed"));
        if (res.status === 409) onDone();
        return;
      }
      toast.success(t("creator.requestSent"));
      setOpen(false);
      onDone();
    } catch {
      toast.error(t("creator.requestFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    setBusy(true);
    const res = await fetch("/api/creator/payout-request", { method: "DELETE" }).catch(() => null);
    setBusy(false);
    if (res?.ok) {
      toast.success(t("creator.requestCancelled"));
      onDone();
    } else {
      toast.error(t("creator.requestFailed"));
    }
  }

  if (request?.status === "open") {
    return (
      <div className="py-5">
        <p className="rounded-[15px] bg-[#fff1d6] px-4 py-3 text-sm leading-6 text-[#8a5a00]">
          {t("creator.requestOpen", { amount: formatChargeNad(Number(request.amount)), date: day(request.created_at) })}
        </p>
        <button type="button" onClick={() => void cancel()} disabled={busy} className="mt-2 text-[13px] text-[#727772] underline">
          {t("creator.cancelRequest")}
        </button>
      </div>
    );
  }

  return (
    <div className="py-5">
      {request?.status === "declined" ? (
        <p className="mb-3 rounded-[15px] bg-[#eceeea] px-4 py-3 text-sm leading-6 text-[#3a3e3a]">
          {t("creator.requestDeclined")}
          {request.decline_reason ? ` ${request.decline_reason}` : ""}
        </p>
      ) : null}
      {!open ? (
        <button type="button" disabled={owed <= 0} onClick={() => setOpen(true)} className={cn(BTN_DARK, "disabled:opacity-40")}>
          {t("creator.requestPayout")}
        </button>
      ) : (
        <form onSubmit={send}>
          <label className="block">
            <span className="text-[13px] font-medium text-[#727772]">{t("creator.payoutDetails")}</span>
            <textarea
              value={details}
              onChange={(e) => setDetails(e.target.value.slice(0, 500))}
              rows={3}
              required
              minLength={6}
              placeholder={t("creator.payoutDetailsHint")}
              className="mt-1.5 w-full rounded-[15px] bg-[#f4f5f2] px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-[var(--accent)]/70"
            />
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="submit" disabled={busy || details.trim().length < 6} className={cn(BTN_DARK, "disabled:opacity-40")}>
              {busy ? t("creator.sending") : t("creator.sendRequest", { amount: formatChargeNad(owed) })}
            </button>
            <button type="button" onClick={() => setOpen(false)} className={BTN_SOFT}>
              {t("creator.cancel")}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
