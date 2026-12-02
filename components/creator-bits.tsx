"use client";

import { useId } from "react";
import type { CreatorDashboard } from "@/lib/creator-dashboard";
import { money } from "@/lib/layby";

const DAY_MS = 86_400_000;

export function Sparkline({ values, bleed = "1.75rem" }: { values: number[]; bleed?: string }) {
  const id = useId();
  const W = 440;
  const H = 66;
  const PW = 424;
  const pad = 6;
  const max = Math.max(...values, 1);
  const pts = values.map((v, i) => [(i / (values.length - 1)) * PW, H - pad - (v / max) * (H - pad * 2 - 4)] as const);
  let d = `M${pts[0]![0]},${pts[0]![1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[i + 2] ?? p2;
    const k = 0.18;
    d += ` C${p1[0] + (p2[0] - p0[0]) * k},${p1[1] + (p2[1] - p0[1]) * k} ${p2[0] - (p3[0] - p1[0]) * k},${p2[1] - (p3[1] - p1[1]) * k} ${p2[0]},${p2[1]}`;
  }
  const end = pts[pts.length - 1]!;
  const flat = max <= 1 && values.every((v) => v === 0);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden className="mt-2 block h-[66px]"
      style={{ marginInline: `-${bleed}`, width: `calc(100% + 2 * ${bleed})` }}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#58b82c" stopOpacity="0.28" />
          <stop offset="1" stopColor="#58b82c" stopOpacity="0" />
        </linearGradient>
      </defs>
      {flat ? null : <path d={`${d} L${PW},${H} L0,${H} Z`} fill={`url(#${id})`} />}
      <path
        d={d}
        fill="none"
        stroke={flat ? "#d9dcd8" : "#3f9a1b"}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeDasharray={flat ? "2 7" : undefined}
        vectorEffect="non-scaling-stroke"
      />
      {flat ? null : <circle cx={end[0]} cy={end[1]} r="4.5" fill="#fff" stroke="#3f9a1b" strokeWidth="2.4" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

/** Commission earned in the last 30 days, a day-by-day running total, and the 30 days before. */
export function creatorEarnings(creator: CreatorDashboard, now: number) {
  const live = creator.sales.filter((s) => s.status !== "void");
  const start = now - 30 * DAY_MS;
  const daily = Array<number>(30).fill(0);
  let current = 0;
  let previous = 0;
  for (const s of live) {
    const at = new Date(s.created_at).getTime();
    const amount = Number(s.amount) || 0;
    if (at >= start && at <= now) {
      current += amount;
      daily[Math.min(29, Math.floor((at - start) / DAY_MS))]! += amount;
    } else if (at >= start - 30 * DAY_MS && at < start) {
      previous += amount;
    }
  }
  let run = 0;
  return { current: money(current), previous: money(previous), series: daily.map((v) => (run += v)) };
}

