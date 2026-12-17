"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChristmasBannerPhoto, PineCornerPhoto, useChristmasLive } from "@/components/christmas-decor";
import { dealImage } from "@/lib/black-friday";
import { cn } from "@/lib/utils";
import { COUPON_RATE, OPENING_DAY_LABEL } from "@/lib/opening-options";

const ENDS_AT = Date.parse("2027-02-01T00:00:00+02:00");
const DELAY_MS = 2500;
/** Holds the visitor's coupon code once they have signed up ("1" on older sign-ups). */
export const OPENING_SIGNED_UP_KEY = "rsh-opening-signed-up";

// Module state survives moving between pages but resets on a full page load,
// so the pop-up shows once per refresh and not on every click.
let shownThisLoad = false;

/** Pages where a pop-up would get in the way of buying or of the form itself. */
const SKIP = /^\/(cart|checkout|login|admin|account|opening|c\/|auth|verify)/;

const read = (store: () => Storage, key: string) => {
  try {
    return store().getItem(key);
  } catch {
    return null;
  }
};

/**
 * Store-opening coupon pop-up. Shows on every page load (refresh), 2.5 seconds in.
 * Visitors who already have a coupon see a "your coupon is ready" version instead.
 */
export function OpeningPopup() {
  const pathname = usePathname() ?? "/";
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const cta = useRef<HTMLAnchorElement>(null);
  const xmas = useChristmasLive();
  const accent = xmas ? "text-[#e7be5b]" : "text-[#5eff38]";

  useEffect(() => {
    if (shownThisLoad || SKIP.test(pathname) || Date.now() >= ENDS_AT) return;
    const t = setTimeout(() => {
      shownThisLoad = true;
      const saved = read(() => localStorage, OPENING_SIGNED_UP_KEY);
      setCode(saved ? (saved.startsWith("RSH-OPEN-") ? saved : "") : null);
      setOpen(true);
    }, DELAY_MS);
    return () => clearTimeout(t);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    cta.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function close() {
    setOpen(false);
  }
  const signedUp = code !== null;

  if (!open || typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-end justify-center bg-black/55 p-3 backdrop-blur-[2px] sm:items-center" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="opening-popup-title"
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "relative max-h-[92dvh] w-full max-w-[420px] overflow-y-auto overscroll-contain rounded-[24px] p-5 pb-[max(1rem,env(safe-area-inset-bottom))] text-white shadow-2xl sm:rounded-[28px] sm:p-6 sm:pb-5",
          xmas
            ? "bg-[#0b2216] ring-1 ring-[#e7be5b]/35"
            : "bg-[#0c110b] bg-[radial-gradient(360px_220px_at_85%_0%,rgba(94,255,56,.32),transparent_65%)]",
        )}
      >
        {xmas ? (
          <>
            <ChristmasBannerPhoto scrim="balanced" className="[&>div]:bg-gradient-to-b [&>div]:from-[#081a10]/70 [&>div]:via-[#0a2115]/85 [&>div]:to-[#081a10]/95" />
            <PineCornerPhoto side="left" className="absolute -left-5 -top-4 h-14 w-auto opacity-90 sm:-left-6 sm:-top-5 sm:h-20" />
          </>
        ) : null}
        <button
          type="button"
          onClick={close}
          aria-label="Close"
          className="absolute right-2.5 top-2.5 z-10 flex h-10 w-10 sm:right-3 sm:top-3 sm:h-11 sm:w-11 items-center justify-center rounded-full bg-white/10 text-2xl leading-none text-white hover:bg-white/20"
        >
          ×
        </button>
        <p className={cn("relative whitespace-nowrap pr-10 text-[10.5px] font-extrabold uppercase tracking-[0.14em] sm:text-[11px] sm:tracking-[0.16em]", accent, xmas && "pl-9 sm:pl-12")}>
          {xmas ? (
            <>
              Christmas gift<span className="hidden min-[380px]:inline"> · New store</span>
            </>
          ) : (
            "New store · Walvis Bay"
          )}
        </p>
        <h2 id="opening-popup-title" className="relative mt-2 font-[family-name:var(--font-oswald)] text-[34px] sm:text-[44px] font-bold uppercase leading-[0.92]">
          {signedUp ? (
            <>
              Your <span className={accent}>{COUPON_RATE}% coupon</span>
              <br />
              is ready
            </>
          ) : (
            <>
              Get <span className={accent}>{COUPON_RATE}% off</span>
              <br />
              at our opening
            </>
          )}
        </h2>
        <p className="relative mt-2.5 text-[14px] leading-snug text-white/80 sm:mt-3 sm:text-[15px] sm:leading-relaxed">
          {signedUp ? (
            <>
              See you on <strong className="text-white">{OPENING_DAY_LABEL}</strong>. Show your coupon at the till or use the
              code online. Valid 5–31 January.
            </>
          ) : (
            <>
              Our online shop is open now. Our Walvis Bay store opens on{" "}
              <strong className="text-white">{OPENING_DAY_LABEL}</strong>. Answer a 2-minute questionnaire and get
              your personal {COUPON_RATE}% coupon straight away, in store or online.
              {xmas ? <span className="hidden sm:inline"> A little gift from us to you this Christmas.</span> : null}
            </>
          )}
        </p>
        <div className="relative mt-3.5 grid grid-cols-3 gap-2 sm:mt-4" aria-hidden>
          {["ECUW2511FG", "RR200W2672", "902268.600"].map((code) => (
            <span key={code} className={cn("flex aspect-[5/4] items-center justify-center rounded-2xl bg-white sm:aspect-square", xmas && "ring-2 ring-[#e7be5b]/60")}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={dealImage(code)} alt="" className="max-h-[80%] max-w-[80%] object-contain mix-blend-multiply" />
            </span>
          ))}
        </div>
        <Link
          ref={cta}
          href={signedUp && code ? `/c/${code}` : "/opening"}
          onClick={() => setOpen(false)}
          className={cn(
            "relative mt-4 flex h-12 shrink-0 items-center justify-center rounded-full text-[15px] font-extrabold uppercase tracking-wider sm:mt-5 sm:h-14 sm:text-base",
            xmas ? "bg-[#b91c1c] text-white hover:bg-[#991b1b]" : "bg-[#5eff38] text-[#0c110b]",
          )}
        >
          {signedUp ? (code ? "View my coupon" : "Find my coupon") : `Get my ${COUPON_RATE}% off`}
        </Link>
        <button type="button" onClick={close} className="relative mt-1 w-full py-2 sm:mt-2 sm:py-2.5 text-center text-sm text-white/60 underline-offset-2 hover:underline">
          No thanks
        </button>
      </div>
    </div>,
    document.body,
  );
}
