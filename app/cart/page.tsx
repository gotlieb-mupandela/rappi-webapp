"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { BagQuotationDialog } from "@/components/bag-quotation-dialog";
import { BlackFridayDiscountRows, BlackFridayGiftRows, cartOffer } from "@/components/black-friday-cart";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { ChristmasCartNote, useChristmasLive } from "@/components/christmas-decor";
import { AssortmentBadge } from "@/components/assortment-label";
import { CHRISTMAS_PATH } from "@/lib/christmas";
import { ProductImage } from "@/components/product-image";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/components/locale-provider";
import { laybyBlockedByDeals } from "@/lib/black-friday";
import { LAYBY, laybyGoodsValue, laybyPlan } from "@/lib/layby";
import { productHeading } from "@/lib/copy";
import { shippingCostById } from "@/lib/shipping";
import { cartCount, cartLineAsProduct, useCart } from "@/lib/stores/cart";
import { QtyStepper } from "@/components/qty-stepper";
import { surtidoSizeLabel } from "@/lib/assortment";
import { sizeDisplayLabel } from "@/lib/product-stock";
import { productPath } from "@/lib/utils";

export default function CartPage() {
  const lines = useCart((s) => s.lines);
  const setQty = useCart((s) => s.setQty);
  const remove = useCart((s) => s.remove);
  const clear = useCart((s) => s.clear);
  const count = cartCount(lines);
  const { t, format, shelf, market } = useLocale();
  const christmasLive = useChristmasLive();

  const rows = useMemo(
    () =>
      lines.map((line) => ({
        line,
        product: cartLineAsProduct(line),
        lineTotal: line.price * line.qty,
      })),
    [lines],
  );

  const subtotal = rows.reduce((s, r) => s + r.lineTotal, 0);
  // Layby uses normal prices, so the plain subtotal decides it (same minimum as checkout).
  // No layby on Black Friday sale items (checked again on the server).
  const saleItems = laybyBlockedByDeals(lines);
  const goods = laybyGoodsValue(subtotal);
  const laybyMarket = market === "na";
  const canLayby = laybyMarket && rows.length > 0 && goods >= LAYBY.MIN_ORDER && saleItems.length === 0;
  const laybyShort = laybyMarket && rows.length > 0 && saleItems.length === 0 && goods < LAYBY.MIN_ORDER
    ? LAYBY.MIN_ORDER - goods
    : 0;
  const laybyDeposit = canLayby ? laybyPlan(goods).deposit : 0;
  const offer = useMemo(() => cartOffer(lines), [lines]);
  const [quoteOpen, setQuoteOpen] = useState(false);

  return (
    <div className="page-shell py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Breadcrumbs items={[{ href: "/", label: t("common.home") }, { label: t("cart.crumb") }]} />
          <h1 className="mt-4 font-[family-name:var(--font-oswald)] text-3xl font-bold uppercase text-[var(--text-secondary)] sm:text-5xl">
            {t("cart.title")}
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {count ? t.plural("count.pieces", count) : t("cart.empty")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="h-11"
            onClick={() => {
              clear();
              toast.message(t("cart.emptied"));
            }}
            disabled={!rows.length}
          >
            {t("cart.emptyBag")}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-11"
            disabled={!rows.length}
            onClick={() => setQuoteOpen(true)}
          >
            {t("cart.quotation")}
          </Button>
          {canLayby ? (
            <Button asChild variant="outline" className="h-11">
              <Link href="/checkout?pay=layby" title={t("cart.laybyHint")}>{t("cart.layby")}</Link>
            </Button>
          ) : null}
          <Button asChild className="h-11" disabled={!rows.length}>
            <Link href="/checkout">{t("common.checkout")}</Link>
          </Button>
        </div>
      </div>

      {!rows.length ? (
        <div className="mt-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-6 py-16 text-center">
          <p className="text-lg font-semibold">{t("cart.empty")}</p>
          <p className="mt-2 text-sm text-[var(--muted)]">
            {t("cart.emptyHint")}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Button asChild className="h-11">
              <Link href="/">{t("common.continueShopping")}</Link>
            </Button>
            {christmasLive ? (
              <Button
                asChild
                variant="outline"
                className="h-11 border-[#c41e3a] text-[#c41e3a] hover:bg-[#c41e3a] hover:text-white"
              >
                <Link href={CHRISTMAS_PATH}>
                  {market === "eu" ? "Voir la boutique de Noël →" : "Shop Christmas Gifts →"}
                </Link>
              </Button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="mt-8 space-y-4">
          <ChristmasCartNote />
          {rows.map(({ line, product, lineTotal }) => (
            <div
              key={`${line.code}-${line.size}`}
              className="grid gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:grid-cols-[96px_minmax(0,1fr)] sm:gap-4"
            >
              <Link href={productPath(product.code)} className="media-frame block w-20 overflow-hidden rounded-lg sm:w-24">
                <ProductImage
                  product={product}
                  src={line.imageUrl}
                  className="aspect-square w-full object-cover"
                  fallbackClassName="aspect-square"
                  sizes="96px"
                  width={192}
                  height={192}
                />
              </Link>
              <div className="min-w-0">
                <Link href={productPath(product.code)} className="line-clamp-2 text-sm font-bold uppercase tracking-wide hover:text-[var(--accent)] sm:text-base">
                  {productHeading(product)}
                </Link>
                <p className="mt-0.5 text-[11px] text-[var(--muted)]">
                  {t("product.codeLabel", { code: product.code })}
                </p>
                <div className="mt-1.5">
                  <AssortmentBadge product={product} />
                </div>
                <p className="mt-2 text-sm text-[var(--muted)]">
                  {t("cart.size")}{" "}
                  <span className="font-semibold text-ink">
                    {surtidoSizeLabel(product, line.size, t, market) ?? sizeDisplayLabel(line.size, t, market)}
                  </span>
                  <span className="mx-2 text-[var(--border-strong)]">·</span>
                  {shelf(line.price)}
                </p>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <QtyStepper
                    value={line.qty}
                    min={0}
                    max={line.sizeStock}
                    onChange={(next) => setQty(line.code, line.size, next)}
                    className="h-11 [&_button]:h-11 [&_button]:w-11"
                  />
                  <div className="flex items-center gap-3">
                    <p className="price text-base font-semibold">{shelf(lineTotal)}</p>
                    <button
                      type="button"
                      onClick={() => remove(line.code, line.size)}
                      className="inline-flex min-h-11 items-center rounded-full px-3 text-xs font-semibold uppercase tracking-wider text-[var(--muted)] hover:bg-[var(--hover)] hover:text-ink"
                    >
                      {t("common.remove")}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
          {offer.gifts.length || offer.discounts.length ? (
            <section aria-label="Your Black Friday deals" className="space-y-3 pt-2">
              <h2 className="text-sm font-bold uppercase tracking-wider">Your Black Friday deals</h2>
              <BlackFridayGiftRows offer={offer} />
              {offer.discounts.length ? (
                <div className="space-y-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm">
                  <BlackFridayDiscountRows offer={offer} format={shelf} />
                  <p className="pt-1 text-xs text-[var(--muted)]">Taken off automatically. You pay the lower price at checkout.</p>
                </div>
              ) : null}
            </section>
          ) : null}
          <div className="sticky bottom-0 z-20 flex flex-col gap-3 rounded-xl border border-[var(--border-strong)] bg-white/95 px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[var(--shadow-soft)] backdrop-blur-xl sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5">
            <p className="text-sm uppercase tracking-wider text-[var(--muted)]">
              {t.plural("count.units", count)}
            </p>
            <div>
              {offer.discountTotal > 0 ? (
                <p className="mb-0.5 flex flex-wrap items-baseline gap-x-2 text-sm">
                  <span className="text-[var(--muted)] line-through">{shelf(subtotal)}</span>
                  <span className="font-semibold text-[#2f8a12]">
                    Black Friday savings -{shelf(offer.discountTotal)}
                  </span>
                </p>
              ) : null}
              <p className="text-xl font-semibold">
                {t("cart.subtotal", { amount: shelf(subtotal - offer.discountTotal) })}
              </p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                {t("cart.deliveryNote", { amount: shelf(shippingCostById("standard")) })}
              </p>
              {canLayby ? (
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {t("cart.laybyFrom", { deposit: format(laybyDeposit), n: LAYBY.TERM_MONTHS })}
                </p>
              ) : laybyShort > 0 ? (
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {t("cart.laybyMore", { amount: format(laybyShort) })}
                </p>
              ) : null}
              {saleItems.length > 0 && goods >= LAYBY.MIN_ORDER ? (
                <p className="mt-1 text-xs text-[var(--muted)]">{t("cart.laybyNoDeals")}</p>
              ) : null}
            </div>
            <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="w-full sm:w-auto"
                onClick={() => setQuoteOpen(true)}
              >
                {t("cart.quotation")}
              </Button>
              {canLayby ? (
                <Button asChild variant="outline" size="lg" className="w-full sm:w-auto">
                  <Link href="/checkout?pay=layby">{t("cart.layby")}</Link>
                </Button>
              ) : null}
              <Button asChild size="lg" className="w-full sm:w-auto">
                <Link href="/checkout">{t("common.checkout")}</Link>
              </Button>
            </div>
          </div>
        </div>
      )}
      <BagQuotationDialog open={quoteOpen} onClose={() => setQuoteOpen(false)} lines={lines} />
    </div>
  );
}
