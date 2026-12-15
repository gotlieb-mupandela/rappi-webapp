"use client";
import { useHydrated } from "@/lib/use-hydrated";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { CheckoutLaybyChoice, type LaybyPlanView } from "@/components/checkout-layby";
import type { LaybySigned } from "@/components/layby-sign";
import { LAYBY_TERMS_PATH } from "@/lib/layby-terms";
import { AssortmentBadge } from "@/components/assortment-label";
import { BlackFridayDiscountRows, BlackFridayGiftRows, cartOffer } from "@/components/black-friday-cart";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectMenu } from "@/components/ui/select-menu";
import { useLocale } from "@/components/locale-provider";
import { formatChargeNad, formatPrice } from "@/lib/format";
import { shippingMethodsSnapshot } from "@/lib/shipping";
import { nadToEur } from "@/lib/i18n/currency";
import { shippingName } from "@/lib/i18n/labels";
import type { Market } from "@/lib/i18n/config";
import type { TFunction } from "@/lib/i18n/translate";
import { surtidoSizeLabel } from "@/lib/assortment";
import { sizeDisplayLabel } from "@/lib/product-stock";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { feedVariantId } from "@/lib/meta/ids";
import { trackMeta } from "@/lib/meta/pixel";
import { displayName } from "@/lib/auth/session";
import { useAuth } from "@/lib/stores/auth";
import { cartCount, cartLineAsProduct, useCart } from "@/lib/stores/cart";
import type { BlackFridayOffer } from "@/lib/black-friday";
import type { CheckoutQuote } from "@/lib/checkout-quote";
import type { Product } from "@/lib/types";
import { defaultVatCountry, formatVatRate, quoteVat, roundMoney, VAT_COUNTRIES } from "@/lib/vat";

type ShippingRow = { id: string; name: string; cost: number };

type CheckoutQuoteView = {
  subtotal: number;
  shipping: number;
  vat: { rate: number; amount: number };
  total: number;
  discount: { code: string; rate: number; amount: number } | null;
  blackFriday: BlackFridayOffer | null;
};

const FALLBACK_SHIPPING: ShippingRow[] = shippingMethodsSnapshot();

export default function CheckoutPage() {
  const router = useRouter();
  const lines = useCart((s) => s.lines);
  const removeLine = useCart((s) => s.remove);
  const user = useAuth((s) => s.user);
  const { t, market } = useLocale();
  const [shippingOptions, setShippingOptions] = useState<ShippingRow[]>(FALLBACK_SHIPPING);
  const [submitting, setSubmitting] = useState(false);
  const authReady = useHydrated();

  const [enteredName, setName] = useState<string | null>(null);
  const name = enteredName ?? (user ? displayName(user) || "" : "");
  const [enteredEmail, setEmail] = useState<string | null>(null);
  const email = enteredEmail ?? user?.email ?? "";
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState(() => defaultVatCountry(market));
  const [method, setMethod] = useState(FALLBACK_SHIPPING[0].id);
  const [notes, setNotes] = useState("");
  const [discountCode, setDiscountCode] = useState("");
  const [quoted, setQuoted] = useState<CheckoutQuoteView | null>(null);
  const [checkingCode, setCheckingCode] = useState(false);
  const [payMode, setPayMode] = useState<"full" | "layby">("full");
  const [laybySigned, setLaybySigned] = useState<LaybySigned | null>(null);
  const [laybyPlan, setLaybyPlan] = useState<LaybyPlanView | null>(null);
  const checkoutTracked = useRef(false);
  // After sign-in, come back with layby still picked.
  const loginHref = `/login?next=${encodeURIComponent(payMode === "layby" ? "/checkout?pay=layby" : "/checkout")}`;


  // "Layby" button in the bag: open checkout with layby picked (it falls back to "pay in full" if not eligible).
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("pay") !== "layby") return;
    void Promise.resolve().then(() => setPayMode("layby"));
  }, []);

  useEffect(() => {
    if (checkoutTracked.current || !lines.length) return;
    checkoutTracked.current = true;
    const contents = lines.map((line) => ({
      id: feedVariantId(line.code, line.size),
      quantity: line.qty,
      item_price: line.price,
    }));
    trackMeta("InitiateCheckout", {
      currency: "NAD",
      value: lines.reduce((sum, line) => sum + line.price * line.qty, 0),
      content_type: "product",
      content_ids: contents.map((item) => item.id),
      contents,
      num_items: cartCount(lines),
    });
  }, [lines]);


  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = createClient();
    void supabase
      .from("shipping_methods")
      .select("id, name, cost")
      .order("sort_order")
      .then(({ data }) => {
        if (data?.length) {
          const byId = new Map(FALLBACK_SHIPPING.map((m) => [m.id, m.cost]));
          setShippingOptions(
            data.map((d) => ({
              ...d,
              cost: byId.has(d.id) ? byId.get(d.id)! : Number(d.cost),
            })),
          );
        }
      });
  }, []);

  const rows = useMemo(
    () =>
      lines.map((line) => ({
        code: line.code,
        name: line.name,
        size: line.size,
        qty: line.qty,
        price: line.price,
        sellAs: line.sellAs,
        packSize: line.packSize ?? null,
        sizeLabel:
          surtidoSizeLabel(cartLineAsProduct(line), line.size, t, market) ?? sizeDisplayLabel(line.size, t, market),
      })),
    [lines, t, market],
  );

  const subtotal = rows.reduce((s, r) => s + r.price * r.qty, 0);
  const shipping = shippingOptions.find((s) => s.id === method) ?? shippingOptions[0];
  const offer = useMemo(() => cartOffer(lines), [lines]);
  // Same taxable base as checkoutPaymentQuote on the server, so the shown total is what DPO charges.
  const vat = quoteVat(
    country,
    offer.discountTotal > 0
      ? roundMoney(subtotal - offer.discountTotal + (shipping?.cost ?? 0))
      : subtotal + (shipping?.cost ?? 0),
  );
  const total = vat.total;
  const pricedSubtotal = quoted?.subtotal ?? subtotal;
  const pricedShipping = quoted?.shipping ?? shipping?.cost ?? 0;
  const pricedVat = quoted?.vat ?? vat;
  const pricedTotal = quoted?.total ?? total;
  const pricedDiscount = quoted?.discount ?? null;
  const pricedOffer = quoted ? (quoted.blackFriday ?? cartOffer([])) : offer;
  const approx = approxCharge(pricedTotal, market, t);

  const loadDiscountQuote = useCallback(
    async (code: string): Promise<CheckoutQuoteView | null> => {
      try {
        const res = await fetch("/api/checkout/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            shippingMethod: method,
            country,
            discountCode: code,
            lines: lines.map((line) => ({
              code: line.code,
              size: line.size,
              qty: line.qty,
            })),
          }),
        });
        const raw = await res.text();
        let data: Partial<CheckoutQuoteView> & { error?: string } = {};
        try {
          data = raw ? (JSON.parse(raw) as Partial<CheckoutQuoteView> & { error?: string }) : {};
        } catch {
          toast.error(t("checkout.failed"));
          return null;
        }
        if (!res.ok || !data.discount || data.subtotal == null || data.total == null || !data.vat) {
          toast.error(checkoutErrorText(data.error, t, t("checkout.discountInvalid")));
          return null;
        }
        return {
          subtotal: data.subtotal,
          shipping: data.shipping ?? 0,
          vat: data.vat,
          total: data.total,
          discount: data.discount,
          blackFriday: data.blackFriday ?? null,
        };
      } catch {
        toast.error(t("checkout.failed"));
        return null;
      }
    },
    [country, lines, method, t],
  );

  const quoteKey = `${method}|${country}|${lines
    .map((line) => `${line.code}:${line.size}:${line.qty}`)
    .join(",")}`;
  const appliedQuoteKey = useRef("");

  useEffect(() => {
    const code = quoted?.discount?.code;
    if (!code || !lines.length) return;
    const key = `${code}|${quoteKey}`;
    if (appliedQuoteKey.current === key) return;
    appliedQuoteKey.current = key;
    let cancelled = false;
    void loadDiscountQuote(code).then((next) => {
      if (cancelled) return;
      if (!next?.discount) {
        appliedQuoteKey.current = "";
        setQuoted(null);
        return;
      }
      appliedQuoteKey.current = `${next.discount.code}|${quoteKey}`;
      setQuoted(next);
    });
    return () => {
      cancelled = true;
      if (appliedQuoteKey.current === key) appliedQuoteKey.current = "";
    };
  }, [lines.length, loadDiscountQuote, quoteKey, quoted?.discount?.code]);
  const pickup = method === "pickup";
  const addressRequired = !pickup;

  async function applyDiscount() {
    const typed = discountCode.trim();
    if (!typed) {
      appliedQuoteKey.current = "";
      setQuoted(null);
      return;
    }
    setCheckingCode(true);
    try {
      const next = await loadDiscountQuote(typed);
      if (!next?.discount) return;
      appliedQuoteKey.current = `${next.discount.code}|${quoteKey}`;
      setQuoted(next);
      setDiscountCode(next.discount.code);
      toast.success(t("checkout.discountApplied"));
    } finally {
      setCheckingCode(false);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!rows.length) {
      toast.error(t("checkout.cartEmpty"));
      return;
    }
    if (!user) {
      toast.error(t("checkout.signInRequired"));
      router.push(loginHref);
      return;
    }
    if (!name || !email) {
      toast.error(t("checkout.completeNameEmail"));
      return;
    }
    if (!phone.trim() || !/^\+?[\d\s().-]{7,20}$/.test(phone.trim())) {
      toast.error(t("checkout.completePhone"));
      return;
    }
    if (!country || (addressRequired && (!address || !city))) {
      toast.error(t("checkout.completeDetails"));
      return;
    }
    const layby = payMode === "layby" && laybyPlan !== null;
    if (layby && !laybySigned) {
      toast.error(t("layby.mustAccept"));
      return;
    }
    setSubmitting(true);
    try {
      let discountForPayment = "";
      if (!layby && discountCode.trim()) {
        const next = await loadDiscountQuote(discountCode.trim());
        if (!next?.discount) return;
        appliedQuoteKey.current = `${next.discount.code}|${quoteKey}`;
        setQuoted(next);
        discountForPayment = next.discount.code;
      } else {
        appliedQuoteKey.current = "";
        setQuoted(null);
      }
      let paying = lines;
      for (let attempt = 0; attempt < 2; attempt++) {
        const res = await fetch("/api/payments/dpo/create", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            email,
            phone: phone.trim(),
            address,
            city,
            country,
            notes,
            shippingMethod: shipping.id,
            reviewedTotal: layby ? laybySigned?.total : pricedTotal,
            discountCode: layby ? undefined : discountForPayment || undefined,
            layby: layby || undefined,
            acceptLayby: layby ? Boolean(laybySigned) : undefined,
            laybySignature: layby && laybySigned
              ? { name: laybySigned.name, image: laybySigned.image, termsVersion: laybySigned.termsVersion }
              : undefined,
            lines: paying.map((line) => ({
              code: line.code,
              size: line.size,
              qty: line.qty,
            })),
          }),
        });
        const raw = await res.text();
        let data: { paymentUrl?: string; error?: string; code?: string; quote?: CheckoutQuote } = {};
        try {
          data = raw ? JSON.parse(raw) : {};
        } catch {
          toast.error(t("checkout.failed"));
          return;
        }
        if (res.status === 401) {
          toast.error(t("checkout.signInRequired"));
          router.push(loginHref);
          return;
        }
        if (res.status === 409 && data.code === "quote_changed" && data.quote) {
          const quote = data.quote;
          const prices = new Map(quote.items.map((item) => [item.code, item.unitPrice]));
          useCart.setState((cart) => ({
            lines: cart.lines.map((line) => {
              const price = prices.get(line.code);
              return price === undefined || price === line.price ? line : { ...line, price, unitPrice: price };
            }),
          }));
          setQuoted(quote.discount ? quote : null);
          setLaybySigned(null);
          toast.error(t("checkout.totalChanged"));
          return;
        }
        const missing = missingProductCodes(data.error);
        if (missing.length) {
          for (const line of paying) {
            if (missing.includes(line.code)) removeLine(line.code, line.size);
          }
          toast.error(t("checkout.removedUnavailable", { codes: missing.join(", ") }));
          paying = paying.filter((line) => !missing.includes(line.code));
          if (paying.length && attempt === 0) continue;
          if (!paying.length) toast.error(t("checkout.cartEmpty"));
          return;
        }
        if (!res.ok || !data.paymentUrl) {
          toast.error(checkoutErrorText(data.error, t, t("checkout.failed")));
          return;
        }
        window.location.href = data.paymentUrl;
        return;
      }
    } catch {
      toast.error(t("checkout.failed"));
    } finally {
      setSubmitting(false);
    }
  }

  if (!rows.length) {
    return (
      <div className="page-shell py-8">
        <Breadcrumbs
          items={[
            { href: "/", label: t("common.home") },
            { href: "/cart", label: t("cart.crumb") },
            { label: t("checkout.crumb") },
          ]}
        />
        <h1 className="mt-4 font-[family-name:var(--font-oswald)] text-3xl uppercase sm:text-4xl">
          {t("checkout.title")}
        </h1>
        <p className="mt-2 max-w-xl text-sm text-[var(--muted)]">
          {t("checkout.emptyHint", {
            standard: formatPrice(100),
            express: formatPrice(150),
          })}
        </p>
        <section className="mt-8 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
          <h2 className="text-sm font-bold uppercase tracking-wider">{t("checkout.shippingOptions")}</h2>
          <ul className="mt-4 space-y-2">
            {shippingOptions.map((s) => (
              <li
                key={s.id}
                className="flex items-center justify-between rounded-xl border border-[var(--border)] px-3 py-3 text-sm"
              >
                <span>{shippingName(s.id, s.name, t)}</span>
                <span className="font-semibold">{s.cost ? formatPrice(s.cost) : t("common.free")}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs leading-relaxed text-[var(--muted)]">{t("checkout.clearingNote")}</p>
        </section>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <Button asChild className="h-11">
            <Link href="/cart">{t("checkout.backToCart")}</Link>
          </Button>
          <Button asChild variant="outline" className="h-11">
            <Link href="/">{t("common.continueShopping")}</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (authReady && !user) {
    return (
      <div className="page-shell py-8">
        <Breadcrumbs
          items={[
            { href: "/", label: t("common.home") },
            { href: "/cart", label: t("cart.crumb") },
            { label: t("checkout.crumb") },
          ]}
        />
        <h1 className="mt-4 font-[family-name:var(--font-oswald)] text-3xl uppercase sm:text-4xl">
          {t("checkout.title")}
        </h1>
        <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
          <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
            <h2 className="font-[family-name:var(--font-oswald)] text-2xl uppercase">
              {t("checkout.signInTitle")}
            </h2>
            <p className="mt-3 max-w-xl text-sm text-[var(--muted)]">
              {t("checkout.signInBody")}
            </p>
            {payMode === "layby" ? (
              <div className="mt-5 flex gap-3 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent)]/5 p-4">
                <svg viewBox="0 0 24 24" className="mt-0.5 h-5 w-5 flex-none text-[var(--accent)]" aria-hidden>
                  <rect x="3" y="5" width="18" height="16" rx="3" fill="none" stroke="currentColor" strokeWidth="1.8" />
                  <path d="M3 10h18M8 3v4M16 3v4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
                <p className="text-sm leading-relaxed text-[var(--muted)]">
                  <span className="block font-semibold text-ink">{t("layby.signInNoteTitle")}</span>
                  {t("layby.signInNote")}{" "}
                  <Link href={LAYBY_TERMS_PATH} className="underline underline-offset-2" target="_blank">
                    {t("layby.howItWorks")}
                  </Link>
                </p>
              </div>
            ) : null}
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg">
                <Link href={loginHref}>{t("checkout.signInCta")}</Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href={loginHref}>{t("checkout.createAccountCta")}</Link>
              </Button>
            </div>
            <p className="mt-4 text-xs text-[var(--muted-2)]">{t("checkout.browseOk")}</p>
          </section>
          <aside className="h-fit rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-soft)]">
            <h2 className="text-sm font-bold uppercase tracking-wider">{t("checkout.summary")}</h2>
            <ul className="mt-4 divide-y divide-[var(--border)] text-sm">
              {rows.map((r) => (
                <li key={`${r.code}-${r.size}`} className="flex flex-col gap-1 py-2 sm:flex-row sm:justify-between">
                  <span className="break-all">
                    {r.code} · {r.sizeLabel} × {r.qty}
                    {r.sellAs ? (
                      <span className="mt-1 block text-xs normal-case tracking-normal text-[var(--muted)]">
                        {r.name}
                      </span>
                    ) : null}
                    {r.sellAs ? (
                      <span className="mt-1 block">
                        <AssortmentBadge
                          product={{ code: r.code, sellAs: r.sellAs, packSize: r.packSize } as Product}
                        />
                      </span>
                    ) : null}
                  </span>
                  <span className="shrink-0">{formatPrice(r.price * r.qty)}</span>
                </li>
              ))}
            </ul>
            {offer.gifts.length ? (
              <div className="mt-2 border-t border-[var(--border)] pt-1 text-sm">
                <BlackFridayGiftRows offer={offer} compact />
              </div>
            ) : null}
            {/* Same lines as the signed-in summary, so the rows add up to the total. */}
            <div className="mt-4 space-y-1 text-sm">
              <p className="flex justify-between text-[var(--muted)]">
                <span>{t("checkout.merchandise")}</span>
                <span>{formatPrice(subtotal)}</span>
              </p>
              {offer.discounts.length ? <BlackFridayDiscountRows offer={offer} format={formatPrice} /> : null}
              <p className="flex justify-between text-[var(--muted)]">
                <span>{t("checkout.shipping")}</span>
                <span>{shipping?.cost ? formatPrice(shipping.cost) : t("common.free")}</span>
              </p>
              <p className="flex justify-between text-[var(--muted)]">
                <span>{t("checkout.vat", { rate: formatVatRate(vat.rate) })}</span>
                <span>{vat.amount ? formatPrice(vat.amount) : t("common.free")}</span>
              </p>
            </div>
            <ChargeTotal label={t("checkout.total")} total={total} approx={approx} />
          </aside>
        </div>
      </div>
    );
  }

  return (
    <div className="page-shell py-8">
      <Breadcrumbs
        items={[
          { href: "/", label: t("common.home") },
          { href: "/cart", label: t("cart.crumb") },
          { label: t("checkout.crumb") },
        ]}
      />
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-[family-name:var(--font-oswald)] text-3xl uppercase sm:text-4xl">
            {t("checkout.title")}
          </h1>
          <p className="mt-2 max-w-xl text-sm text-[var(--muted)]">
            {market === "eu" ? t("checkout.introEur") : t("checkout.introNad")}
          </p>
        </div>
      </div>

      <form id="checkout-form" onSubmit={onSubmit} className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
        <div className="space-y-4">
          <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <h2 className="text-sm font-bold uppercase tracking-wider">{t("checkout.address")}</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <Field label={t("checkout.fullName")}>
                <Input value={name} onChange={(e) => setName(e.target.value)} required />
              </Field>
              <Field label={t("checkout.email")}>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </Field>
              <div className="sm:col-span-2">
                <Field label={t("checkout.phone")}>
                  <Input
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder={t("checkout.phonePlaceholder")}
                    required
                  />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label={t("checkout.street")}>
                  <Input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    required={addressRequired}
                  />
                </Field>
              </div>
              <Field label={t("checkout.city")}>
                <Input
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  required={addressRequired}
                />
              </Field>
              <Field label={t("checkout.country")}>
                <SelectMenu
                  value={country}
                  onChange={setCountry}
                  required
                  aria-label={t("checkout.country")}
                  placeholder={t("checkout.countryPlaceholder")}
                  options={[...VAT_COUNTRIES]
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map((row) => ({ value: row.name, label: row.name }))}
                />
              </Field>
            </div>
          </section>
          <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <h2 className="text-sm font-bold uppercase tracking-wider">{t("checkout.method")}</h2>
            <div className="mt-4 space-y-2">
              {shippingOptions.map((s) => (
                <label
                  key={s.id}
                  className="flex min-w-0 cursor-pointer flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] px-3 py-3 transition-colors has-[:checked]:border-[var(--accent)]"
                >
                  <span className="flex min-w-0 items-center gap-3 text-sm">
                    <input
                      type="radio"
                      name="ship"
                      checked={method === s.id}
                      onChange={() => setMethod(s.id)}
                      className="accent-[var(--accent)]"
                    />
                    <span className="min-w-0 break-words">{shippingName(s.id, s.name, t)}</span>
                  </span>
                  <span className="shrink-0 text-sm font-semibold">
                    {s.cost ? formatPrice(s.cost) : t("common.free")}
                  </span>
                </label>
              ))}
            </div>
            <p className="mt-3 rounded-lg bg-[var(--surface-2)] px-3 py-2 text-xs leading-relaxed text-[var(--muted)]">
              {t("checkout.clearingNote")}{" "}
              <Link href="/terms" className="underline">
                {t("footer.terms")}
              </Link>
            </p>
          </section>
          <CheckoutLaybyChoice
            key={subtotal}
            lines={lines.map((line) => ({ code: line.code, size: line.size, qty: line.qty }))}
            method={method}
            country={country}
            merchandise={subtotal}
            mode={payMode}
            onMode={setPayMode}
            signed={laybySigned}
            onSigned={setLaybySigned}
            email={email}
            name={name}
            onPlan={setLaybyPlan}
          />
          <section
            className={`rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5${payMode === "layby" && laybyPlan ? " hidden" : ""}`}
          >
            <h2 className="text-sm font-bold uppercase tracking-wider">{t("checkout.discountCode")}</h2>
            <p className="mt-2 text-sm text-[var(--muted)]">{t("checkout.discountHint")}</p>
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <Input
                value={discountCode}
                onChange={(e) => setDiscountCode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void applyDiscount();
                  }
                }}
                placeholder={t("checkout.discountPlaceholder")}
                aria-label={t("checkout.discountCode")}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                className="sm:flex-1"
              />
              <Button
                type="button"
                variant="outline"
                className="sm:w-auto"
                disabled={checkingCode || submitting}
                onClick={() => void applyDiscount()}
              >
                {checkingCode ? t("checkout.checkingDiscount") : t("checkout.applyDiscount")}
              </Button>
            </div>
            {pricedDiscount ? (
              <div className="mt-3 flex items-center justify-between gap-3 text-sm">
                <p className="text-[var(--muted)]">
                  {t("checkout.discountLine", {
                    code: pricedDiscount.code,
                    rate: formatVatRate(pricedDiscount.rate),
                  })}
                </p>
                <button
                  type="button"
                  className="inline-flex min-h-11 items-center px-2 text-xs font-semibold uppercase tracking-wider text-[var(--muted)] hover:text-ink"
                  onClick={() => {
                    appliedQuoteKey.current = "";
                    setDiscountCode("");
                    setQuoted(null);
                  }}
                >
                  {t("checkout.removeDiscount")}
                </button>
              </div>
            ) : null}
          </section>
          <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
            <Label>{t("checkout.notes")}</Label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-2 h-24 w-full rounded-xl border border-[var(--border)] bg-[var(--bg-elevated)] p-3 text-sm"
              placeholder={t("common.optional")}
            />
          </section>
        </div>

        <aside className="h-fit rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-[var(--shadow-soft)] lg:sticky lg:top-28">
          <h2 className="text-sm font-bold uppercase tracking-wider">{t("checkout.summary")}</h2>
            <ul className="mt-4 divide-y divide-[var(--border)] text-sm">
              {rows.map((r) => (
                <li key={`${r.code}-${r.size}`} className="flex flex-col gap-1 py-2 sm:flex-row sm:justify-between">
                  <span className="break-all">
                    {r.code} · {r.sizeLabel} × {r.qty}
                    {r.sellAs ? (
                      <span className="mt-1 block text-xs normal-case tracking-normal text-[var(--muted)]">
                        {r.name}
                      </span>
                    ) : null}
                    {r.sellAs ? (
                      <span className="mt-1 block">
                        <AssortmentBadge
                          product={{ code: r.code, sellAs: r.sellAs, packSize: r.packSize } as Product}
                        />
                      </span>
                    ) : null}
                  </span>
                  <span className="shrink-0">{formatPrice(r.price * r.qty)}</span>
                </li>
              ))}
            </ul>
            {pricedOffer.gifts.length ? (
              <div className="mt-2 border-t border-[var(--border)] pt-1">
                <BlackFridayGiftRows offer={pricedOffer} compact />
              </div>
            ) : null}
            <div className="mt-4 space-y-1 text-sm">
            <p className="flex justify-between text-[var(--muted)]">
              <span>{t("checkout.merchandise")}</span>
              <span>{formatPrice(pricedSubtotal)}</span>
            </p>
            <BlackFridayDiscountRows offer={pricedOffer} format={formatPrice} />
            {pricedDiscount ? (
              <p className="flex justify-between text-[var(--muted)]">
                <span>
                  {t("checkout.discountLine", {
                    code: pricedDiscount.code,
                    rate: formatVatRate(pricedDiscount.rate),
                  })}
                </span>
                <span>
                  {pricedDiscount.amount > 0
                    ? `-${formatPrice(pricedDiscount.amount)}`
                    : "Black Friday saves you more"}
                </span>
              </p>
            ) : null}
            <p className="flex justify-between text-[var(--muted)]">
              <span>{t("checkout.shipping")}</span>
              <span>{pricedShipping ? formatPrice(pricedShipping) : t("common.free")}</span>
            </p>
            <p className="flex justify-between text-[var(--muted)]">
              <span>{t("checkout.vat", { rate: formatVatRate(pricedVat.rate) })}</span>
              <span>{pricedVat.amount ? formatPrice(pricedVat.amount) : t("common.free")}</span>
            </p>
            <ChargeTotal
              label={t("checkout.total")}
              total={pricedTotal}
              approx={approx}
              rowClassName="pt-2"
            />
            {payMode === "layby" && laybyPlan ? (
              <div className="mt-3 rounded-lg border border-[var(--accent)] p-3 text-[13px]">
                <p className="flex justify-between font-semibold">
                  <span>{t("layby.total")}</span>
                  <span>{formatPrice(laybyPlan.total)}</span>
                </p>
                <p className="mt-1 flex justify-between font-bold text-[var(--accent)]">
                  <span>{t("layby.today")}</span>
                  <span>{formatPrice(laybyPlan.deposit)}</span>
                </p>
                <p className="mt-1 text-xs text-[var(--muted)]">{t("layby.point3")}</p>
              </div>
            ) : null}
          </div>
          <Button
            type="submit"
            size="lg"
            className="mt-6 hidden w-full md:inline-flex"
            disabled={submitting || !user || checkingCode}
          >
            {submitting
              ? t("checkout.payingDpo")
              : payMode === "layby" && laybyPlan
                ? t("layby.payDeposit", { amount: formatPrice(laybyPlan.deposit) })
                : t("checkout.payDpo")}
          </Button>
          <p className="mt-3 hidden text-center text-xs text-[var(--muted-2)] md:block">
            {market === "eu" ? t("checkout.totalsEur") : t("checkout.totalsNad")}
          </p>
          <p className="mt-3 text-center text-xs leading-relaxed text-[var(--muted)]">
            {t("checkout.agreeBefore")}{" "}
            <Link href="/terms" className="underline">
              {t("footer.terms")}
            </Link>{" "}
            {t("checkout.agreeAnd")}{" "}
            <Link href="/returns" className="underline">
              {t("checkout.returnsPolicy")}
            </Link>
            {t("checkout.agreeAfter")}
          </p>
        </aside>
      </form>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-[var(--header-bg-scrolled)] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-xl md:hidden">
        <div className="mx-auto flex max-w-[1440px] items-center gap-3">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wider text-[var(--muted)]">{t("checkout.total")}</p>
            <p className="price text-lg font-semibold">{formatChargeNad(pricedTotal)}</p>
            {approx ? (
              <p className="max-w-[11rem] text-[10px] font-normal leading-tight text-[var(--muted)]">
                {approx}
              </p>
            ) : null}
          </div>
          <Button
            type="submit"
            form="checkout-form"
            size="lg"
            className="min-w-0 flex-1"
            disabled={submitting || !user || checkingCode}
          >
            {submitting
              ? t("checkout.payingDpo")
              : payMode === "layby" && laybyPlan
                ? t("layby.payDeposit", { amount: formatPrice(laybyPlan.deposit) })
                : t("checkout.payDpo")}
          </Button>
        </div>
      </div>
      <div className={approx ? "h-32 md:hidden" : "h-24 md:hidden"} />
    </div>
  );
}

/**
 * Euro is display-only. The charge currency comes from server-only `dpoCurrency()`
 * (`DPO_CURRENCY`, default NAD) and is not on the client, so the payable line stays N$.
 */
function approxCharge(total: number, market: Market, t: TFunction) {
  if (market !== "eu") return null;
  return t("checkout.approxCharged", {
    eur: nadToEur(total).toFixed(2),
    charged: formatChargeNad(total),
  });
}

function ChargeTotal({
  label,
  total,
  approx,
  rowClassName = "",
}: {
  label: string;
  total: number;
  approx: string | null;
  rowClassName?: string;
}) {
  return (
    <div>
      <p className={`flex justify-between text-lg font-semibold ${rowClassName}`.trim()}>
        <span>{label}</span>
        <span>{formatChargeNad(total)}</span>
      </p>
      {approx ? (
        <p className="mt-1 text-right text-xs font-normal leading-snug text-[var(--muted)]">{approx}</p>
      ) : null}
    </div>
  );
}

function missingProductCodes(error: string | undefined) {
  const match = error?.trim().match(/^Product (.+) was not found\.$/);
  if (!match) return [];
  return match[1]
    .split(",")
    .map((code) => code.trim())
    .filter(Boolean);
}

function checkoutErrorText(error: string | undefined, t: TFunction, fallback: string) {
  const text = (error ?? "").trim();
  if (text === "That discount code is not valid.") return t("checkout.discountInvalid");
  if (text === "Could not check the discount code.") return t("checkout.discountUnavailable");
  return friendlyCheckoutError(error, fallback);
}

function friendlyCheckoutError(error: string | undefined, fallback: string) {
  const text = (error ?? "").trim();
  if (!text || /^fetch failed$/i.test(text) || /failed to fetch/i.test(text)) {
    return fallback;
  }
  return text;
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <Label>{label}</Label>
      {children}
    </label>
  );
}
