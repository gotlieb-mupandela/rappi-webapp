"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/locale-provider";
import { isBlackFridayLive } from "@/lib/black-friday";
import { countdownParts, NEW_YEAR_PATH, newYearPhase } from "@/lib/new-year";

const pad = (n: number) => String(n).padStart(2, "0");

const CONFETTI_COLOURS = ["#f2c45a", "#9dff6b", "#58b82c", "#ffffff", "#e7be5b"];

/** Deterministic 0..1 values so every visit draws the same pattern. */
const rand = (i: number, salt: number) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

/** Falling confetti layer inside a positioned parent. */
function Confetti({ count, fall, burst = false }: { count: number; fall: number; burst?: boolean }) {
  return (
    <div className={burst ? "ny-confetti-burst" : "ny-confetti"} aria-hidden>
      {Array.from({ length: count }, (_, i) => {
        const w = 3 + Math.round(rand(i, 1) * (burst ? 5 : 3));
        const long = rand(i, 2) > 0.5;
        return (
          <i
            key={i}
            style={
              {
                left: `${(rand(i, 3) * 100).toFixed(2)}%`,
                width: w,
                height: long ? w * 2 : w,
                borderRadius: rand(i, 4) > 0.7 ? "50%" : undefined,
                background: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length],
                "--d": `${(burst ? 2.6 : 5) + rand(i, 5) * (burst ? 2 : 5)}s`,
                "--delay": `${burst ? rand(i, 6) * 0.9 : -rand(i, 6) * 10}s`,
                "--x": `${Math.round((rand(i, 7) - 0.5) * (burst ? 160 : 60))}px`,
                "--r": `${Math.round(360 + rand(i, 8) * 540)}deg`,
                "--fall": `${fall}px`,
                "--rest": `${Math.round(rand(i, 9) * 90)}%`,
              } as React.CSSProperties
            }
          />
        );
      })}
    </div>
  );
}

const BURST_KEY = "rsh-ny-confetti";

/** One short confetti shower: first visit per browser session, and again at midnight. */
function ConfettiBurst({ celebrating }: { celebrating: boolean }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const key = `${BURST_KEY}-${celebrating ? "celebrate" : "countdown"}`;
    try {
      if (sessionStorage.getItem(key)) return;
    } catch {
      return;
    }
    // Mark as seen only once it actually plays (dev mode runs effects twice).
    const start = window.setTimeout(() => {
      try {
        sessionStorage.setItem(key, "1");
      } catch {}
      setShow(true);
    }, 600);
    const stop = window.setTimeout(() => setShow(false), 6500);
    return () => {
      window.clearTimeout(start);
      window.clearTimeout(stop);
    };
  }, [celebrating]);
  if (!show) return null;
  return <Confetti count={70} fall={typeof window === "undefined" ? 900 : window.innerHeight + 40} burst />;
}

/**
 * Current time, ticking every second, only after hydration. Pages stay static/cached:
 * the server renders nothing, the browser decides whether New Year is live.
 */
function useNow() {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

/** Slim strip above the Layby strip on every storefront page (hidden in checkout). */
export function NewYearTopStrip() {
  const now = useNow();
  const pathname = usePathname();
  const { market } = useLocale();
  if (now === null || isBlackFridayLive()) return null;
  if (pathname?.startsWith("/checkout") || pathname === "/login") return null;
  const phase = newYearPhase(now);
  if (!phase) return null;
  const fr = market === "eu";

  let middle: React.ReactNode;
  if (phase.phase === "countdown") {
    const c = countdownParts(phase.target - now);
    middle = (
      <>
        <span className="hidden text-white/80 sm:inline">{fr ? `${phase.year} commence dans` : `${phase.year} starts in`}</span>
        <span className="font-semibold tabular-nums text-[#9dff6b]">
          {c.days}d {pad(c.hours)}h {pad(c.minutes)}m {pad(c.seconds)}s
        </span>
      </>
    );
  } else {
    middle = <span className="text-white/85">{fr ? `Bonne année ${phase.year} !` : `Happy New Year ${phase.year}!`}</span>;
  }

  return (
    <div className="relative bg-[#070b14] text-white">
      <Confetti count={10} fall={44} />
      <ConfettiBurst celebrating={phase.phase === "celebrate"} />
      <div className="relative flex h-8 items-center justify-center gap-2 overflow-hidden whitespace-nowrap px-2.5 text-[10.5px] sm:h-9 sm:gap-3 sm:px-3 sm:text-[12px]">
        <span className="font-bold uppercase tracking-[0.07em] text-[#f2c45a] sm:tracking-[0.1em]">
          {fr ? "Nouvelle année" : "New Year, New Gear"}
        </span>
        <span className="opacity-35" aria-hidden>
          ·
        </span>
        {middle}
        <Link
          href={NEW_YEAR_PATH}
          className="ml-0.5 inline-flex shrink-0 items-center rounded-full bg-[var(--accent)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.05em] text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-bright)] sm:px-3 sm:py-1 sm:text-[10.5px]"
        >
          {fr ? "Voir →" : "Shop →"}
        </Link>
      </div>
    </div>
  );
}

/** Compact countdown banner for the homepage, placed between the existing sections. */
export function NewYearHomeBanner() {
  const now = useNow();
  const { market } = useLocale();
  if (now === null) return null;
  const phase = newYearPhase(now);
  if (!phase) return null;
  const fr = market === "eu";
  const c = phase.phase === "countdown" ? countdownParts(phase.target - now) : null;
  const units = c
    ? [
        [c.days, fr ? "Jours" : "Days"],
        [c.hours, fr ? "Heures" : "Hours"],
        [c.minutes, "Mins"],
        [c.seconds, fr ? "Sec" : "Secs"],
      ]
    : [];

  return (
    <section className="page-shell py-6 sm:py-8" aria-label={fr ? "Nouvelle année" : "New Year"}>
      <div className="relative overflow-hidden rounded-2xl bg-[#070b14] bg-[radial-gradient(700px_260px_at_85%_30%,rgba(88,184,44,0.28),transparent_60%),radial-gradient(500px_220px_at_8%_100%,rgba(242,196,90,0.14),transparent_60%)] px-5 py-6 text-white sm:px-8 sm:py-7">
        <Confetti count={c ? 26 : 40} fall={320} />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#f2c45a]">
              {c ? (fr ? `Compte à rebours ${phase.year}` : `Countdown to ${phase.year}`) : fr ? "Bonne année" : "Happy New Year"}
            </p>
            <h2 className="mt-2 font-[family-name:var(--font-oswald)] text-3xl uppercase leading-none tracking-tight sm:text-4xl">
              {c ? (
                <>
                  {fr ? "Nouvelle année. Nouvel équipement." : "New year. New gear."} <span className="text-[#9dff6b]">{phase.year}</span>
                </>
              ) : (
                <>
                  {fr ? "Bonne année de " : "Happy New Year from "}
                  <span className="text-[#9dff6b]">RAPPI</span>
                </>
              )}
            </h2>
            <p className="mt-2 text-sm text-white/70">
              {c
                ? fr
                  ? "Minuit, 1er janvier · heure de Namibie"
                  : "Midnight, 1 January · Namibia time"
                : fr
                  ? "Les collections 2027 sont arrivées."
                  : "The 2027 collections are here."}
            </p>
          </div>

          <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
            {c ? (
              <div className="flex gap-2" role="timer" aria-live="off">
                {units.map(([n, label], i) => (
                  <div key={String(label)} className="w-[4.25rem] rounded-xl border border-white/15 bg-white/[0.06] py-2 text-center sm:w-20">
                    <div className={`font-[family-name:var(--font-oswald)] text-3xl font-semibold leading-none tabular-nums sm:text-4xl ${i === 3 ? "text-[#9dff6b]" : ""}`}>
                      {pad(Number(n))}
                    </div>
                    <div className="mt-1 text-[9.5px] font-semibold uppercase tracking-[0.18em] text-white/60">{label}</div>
                  </div>
                ))}
              </div>
            ) : null}
            <Link
              href={NEW_YEAR_PATH}
              className="inline-flex h-11 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] px-6 text-xs font-bold uppercase tracking-[0.08em] text-[var(--on-accent)] transition-colors hover:bg-[var(--accent-bright)]"
            >
              {c ? (fr ? "Voir les nouveautés" : "Shop the New Year drop") : fr ? "Voir les nouveautés" : "See what's new"}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
