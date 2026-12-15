"use client";

import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { useHydrated } from "@/lib/use-hydrated";
import {
  MARKET_COOKIE,
  MARKET_COOKIE_MAX_AGE,
  MARKET_META,
  MARKET_SOURCE_COOKIE,
  MARKET_SOURCE_STORAGE_KEY,
  MARKET_STORAGE_KEY,
  htmlLang,
  isMarket,
  isMarketSource,
  type Market,
  type MarketSource,
} from "@/lib/i18n/config";
import { detectMarketFromSignals } from "@/lib/i18n/detect";
import { formatMoney } from "@/lib/i18n/currency";
import { marketVatRate, withVat } from "@/lib/vat";
import { makeT, type TFunction } from "@/lib/i18n/translate";

type LocaleContextValue = {
  market: Market;
  setMarket: (market: Market, source?: MarketSource) => void;
  t: TFunction;
  format: (nad: number) => string;
  /** Formats a net (ex-VAT) price as the shopper pays it, VAT included. */
  shelf: (netNad: number) => string;
  vatRate: number;
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

function writeCookie(name: string, value: string) {
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${MARKET_COOKIE_MAX_AGE}; SameSite=Lax`;
}

function applyMarketDom(market: Market) {
  const root = document.documentElement;
  root.lang = htmlLang(market);
  root.dataset.market = market;
}

export function persistMarket(market: Market, source: MarketSource) {
  applyMarketDom(market);
  writeCookie(MARKET_COOKIE, market);
  writeCookie(MARKET_SOURCE_COOKIE, source);
  try {
    localStorage.setItem(MARKET_STORAGE_KEY, market);
    localStorage.setItem(MARKET_SOURCE_STORAGE_KEY, source);
  } catch {
    /* ignore */
  }
}

function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

function readStoredMarket(): { market: Market | null; source: MarketSource | null } {
  try {
    const market = localStorage.getItem(MARKET_STORAGE_KEY);
    const source = localStorage.getItem(MARKET_SOURCE_STORAGE_KEY);
    return {
      market: isMarket(market) ? market : null,
      source: isMarketSource(source) ? source : null,
    };
  } catch {
    return { market: null, source: null };
  }
}

export function LocaleProvider({
  children,
  initialMarket,
}: {
  children: ReactNode;
  initialMarket: Market;
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const [override, setOverride] = useState<Market | null>(null);
  const preference = useMemo(() => {
    if (!hydrated) return null;
    const stored = readStoredMarket();
    const cookieMarket = readCookie(MARKET_COOKIE);
    const cookieSource = readCookie(MARKET_SOURCE_COOKIE);

    if (stored.source === "manual" && stored.market) {
      return { market: stored.market, source: "manual" as const };
    }

    if (cookieSource === "manual" && isMarket(cookieMarket)) {
      return { market: cookieMarket, source: "manual" as const };
    }

    if (isMarket(cookieMarket)) {
      return { market: cookieMarket, source: "auto" as const };
    }

    let tz = "";
    try {
      tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    } catch {
      tz = "";
    }
    const detected = detectMarketFromSignals({
      acceptLanguage: navigator.language,
      timeZone: tz,
    });
    return { market: detected, source: "auto" as const };
  }, [hydrated]);
  const market = override ?? preference?.market ?? initialMarket;
  useLayoutEffect(() => {
    if (preference) persistMarket(preference.market, preference.source);
  }, [preference]);

  const setMarket = useCallback(
    (next: Market, nextSource: MarketSource = "manual") => {
      persistMarket(next, nextSource);
      setOverride(next);
      if (next !== market) router.refresh();
    },
    [router, market],
  );

  const t = useMemo(() => makeT(market), [market]);
  const format = useCallback((nad: number) => formatMoney(nad, market), [market]);
  const vatRate = marketVatRate(market);
  const shelf = useCallback(
    (netNad: number) => formatMoney(withVat(netNad, vatRate), market),
    [market, vatRate],
  );

  const value = useMemo(
    () => ({ market, setMarket, t, format, shelf, vatRate }),
    [market, setMarket, t, format, shelf, vatRate],
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  const ctx = useContext(LocaleContext);
  if (!ctx) {
    throw new Error("useLocale must be used within LocaleProvider");
  }
  return ctx;
}

export function useT() {
  return useLocale().t;
}

export function useMoney() {
  const { format, shelf, vatRate, market } = useLocale();
  return { format, shelf, vatRate, market, currency: MARKET_META[market].currency };
}
