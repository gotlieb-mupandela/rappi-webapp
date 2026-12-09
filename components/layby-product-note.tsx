"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { useLocale } from "@/components/locale-provider";
import { isBlackFridayLive, productDeal } from "@/lib/black-friday";
import { formatPrice } from "@/lib/format";
import { LAYBY, laybyPlan } from "@/lib/layby";
import { LAYBY_TERMS_PATH } from "@/lib/layby-terms";
import type { Product } from "@/lib/types";

/** Namibian VAT, added at checkout on top of the shelf price. */
const NA_VAT = 0.15;

/** Product pages are cached for days, so the sale end date is checked in the browser. */
const noSubscribe = () => () => {};
function useSaleLive() {
  return useSyncExternalStore(noSubscribe, () => isBlackFridayLive(), () => isBlackFridayLive());
}

/**
 * "Or layby it: N$… today" under Add to bag, for items that can go on layby on their own:
 * N$500 or more, in stock, Namibian dollars, and not on a live promotion.
 */
export function LaybyProductNote({ product, soldOut }: { product: Product; soldOut: boolean }) {
  const { t, market } = useLocale();
  const saleLive = useSaleLive();
  if (market !== "na" || soldOut || !(product.price >= LAYBY.MIN_ORDER)) return null;
  if (saleLive && productDeal(product)) return null;
  const plan = laybyPlan(product.price * (1 + NA_VAT));

  return (
    <div className="mt-4 flex gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5">
      <svg viewBox="0 0 24 24" className="mt-0.5 h-5 w-5 flex-none text-[var(--accent)]" aria-hidden>
        <rect x="3" y="5" width="18" height="16" rx="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M3 10h18M8 3v4M16 3v4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      <p className="text-sm leading-relaxed text-[var(--muted)]">
        <span className="block font-semibold text-ink">{t("layby.pdpTitle", { deposit: formatPrice(plan.deposit) })}</span>
        {t("layby.pdpBody", { n: LAYBY.TERM_MONTHS, monthly: formatPrice(plan.monthly) })}{" "}
        <Link href={LAYBY_TERMS_PATH} className="font-medium text-ink underline underline-offset-2">
          {t("layby.howItWorks")}
        </Link>
      </p>
    </div>
  );
}
