"use client";

import Link from "next/link";
import { useId, type ReactNode } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import type { useLocale } from "@/components/locale-provider";
import type { Order } from "@/lib/types";
import { cn } from "@/lib/utils";

/** The white rounded card every account screen is built from. */
export const CARD =
  "rounded-[28px] bg-white shadow-[0_0_0_1px_rgba(14,20,14,0.04),0_1px_2px_rgba(14,20,14,0.04),0_12px_32px_-12px_rgba(14,20,14,0.1)]";

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn("animate-pulse rounded-xl bg-black/[0.06]", className)} />;
}

/** Brand motif: slanted progress segments, like the italic Rappi R. */
export function Segments({
  states,
  dark = false,
  className,
}: {
  states: ("done" | "now" | "todo")[];
  dark?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("grid gap-1.5 sm:gap-2", className)} style={{ gridTemplateColumns: `repeat(${states.length}, 1fr)` }}>
      {states.map((s, i) => (
        <span
          key={i}
          aria-hidden
          className={cn(
            "relative block h-[10px] -skew-x-[32deg] overflow-hidden rounded-[3px]",
            dark ? "bg-white/[0.14]" : "bg-[#e3e6e1]",
            s === "done" && "bg-gradient-to-r from-[var(--accent)] to-[#7cd84c]",
          )}
        >
          {s === "now" ? (
            <span className="absolute inset-y-0 left-0 w-3/5 bg-gradient-to-r from-[var(--accent)] to-[#7cd84c] shadow-[0_0_14px_2px_rgba(124,216,76,0.65)]" />
          ) : null}
        </span>
      ))}
    </div>
  );
}

export function Chip({ children }: { children: ReactNode }) {
  return (
    <span
      aria-hidden
      className="grid h-[34px] w-[34px] shrink-0 place-items-center rounded-[11px] bg-[#f1f2ef] text-[#3a3e3a] [&>svg]:h-4 [&>svg]:w-4"
    >
      {children}
    </span>
  );
}

export function SoftPill({ tone, children }: { tone: "green" | "amber" | "gray"; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex h-[26px] items-center gap-1.5 whitespace-nowrap rounded-full pl-2.5 pr-3 text-[12.5px] font-semibold",
        tone === "green" && "bg-[#e8f6df] text-[#1f5a0b]",
        tone === "amber" && "bg-[#fff1d6] text-[#8a5a00]",
        tone === "gray" && "bg-[#eceeea] text-[#3a3e3a]",
      )}
    >
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
      {children}
    </span>
  );
}

export function orderTitle(order: Order, t: ReturnType<typeof useLocale>["t"]) {
  const first = order.items[0];
  if (!first) return t.plural("count.lines", order.items.length);
  if (order.items.length === 1) return first.name;
  return `${first.name} ${t("account.moreItems", { n: order.items.length - 1 })}`;
}


/** Page title block shared by every account screen. */
export function PageHeader({
  title,
  subtitle,
  back,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  back?: { href: string; label: string };
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        {back ? (
          <Link
            href={back.href}
            className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-[#727772] transition-colors hover:text-black"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            {back.label}
          </Link>
        ) : null}
        <h1 className="text-[31px] font-semibold leading-[1.04] tracking-[-0.04em] text-black sm:text-[42px]">{title}</h1>
        {subtitle ? (
          <p className="mt-2.5 max-w-2xl text-[15px] leading-6 tracking-[-0.014em] text-[#727772] sm:text-[17px]">{subtitle}</p>
        ) : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2.5">{actions}</div> : null}
    </header>
  );
}

/** Quiet empty card with one clear next step. */
export function EmptyCard({
  title,
  body,
  href,
  cta,
  icon,
}: {
  title: string;
  body?: string;
  href?: string;
  cta?: string;
  icon?: ReactNode;
}) {
  return (
    <section className={cn(CARD, "flex flex-col items-start p-7 sm:p-9")}>
      {icon ? <Chip>{icon}</Chip> : null}
      <p className={cn("text-[19px] font-semibold leading-tight tracking-[-0.03em]", icon && "mt-5")}>{title}</p>
      {body ? <p className="mt-2 max-w-lg text-[14.5px] leading-6 text-[#727772]">{body}</p> : null}
      {href && cta ? (
        <Link
          href={href}
          className="mt-6 inline-flex h-11 items-center gap-2 rounded-full bg-black px-5 text-[14.5px] font-semibold text-white"
        >
          {cta}
          <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      ) : null}
    </section>
  );
}

export function SkeletonCard({ lines = 2 }: { lines?: number }) {
  return (
    <section className={cn(CARD, "p-7")} aria-busy="true">
      <Skeleton className="h-5 w-40" />
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className="mt-4 h-4 w-3/4 max-w-md" />
      ))}
    </section>
  );
}

/** Circular progress for a layby. */
export function LaybyRing({ pct, label, size = 128 }: { pct: number; label: string; size?: number }) {
  const id = useId();
  const circ = 2 * Math.PI * 54;
  const small = size < 100;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg viewBox="0 0 128 128" className="h-full w-full" aria-hidden>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#8fe35c" />
            <stop offset="1" stopColor="#3f9a1b" />
          </linearGradient>
        </defs>
        <circle cx="64" cy="64" r="54" fill="none" stroke="#eceeea" strokeWidth="12" />
        <circle
          cx="64"
          cy="64"
          r="54"
          fill="none"
          stroke={`url(#${id})`}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={`${(pct / 100) * circ} ${circ}`}
          transform="rotate(-90 64 64)"
        />
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <b className={cn("font-semibold leading-none tracking-[-0.04em] tabular-nums", small ? "text-[17px]" : "text-[31px]")}>{pct}%</b>
        {small ? null : <small className="mt-1 text-xs font-medium text-[#727772]">{label}</small>}
      </div>
    </div>
  );
}
