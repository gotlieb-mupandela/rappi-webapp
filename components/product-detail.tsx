"use client";

import { MessageCircle, Share2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { shareContent } from "@/lib/native";
import type { Product } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { BlackFridayProductDeal } from "@/components/black-friday";
import {
  ChristmasCardBadge,
  ChristmasProductNote,
  useChristmasLive,
} from "@/components/christmas-decor";
import { MobileBuyBar } from "@/components/mobile-buy-bar";
import { christmasProductBadge } from "@/lib/christmas";
import { ProductGallery } from "@/components/product-gallery";
import { QtyStepper } from "@/components/qty-stepper";
import { AssortmentBadge, AssortmentCurves, AssortmentHint } from "@/components/assortment-label";
import {
  clientAssortment,
  getAssortment,
  isFootwearSku,
  isRecordedApparelPack,
  packTitleSuffix,
  recordedPackContents,
  shoeTextForMarket,
  surtidoSizeLabel,
} from "@/lib/assortment";
import { productDescription, productHeading } from "@/lib/copy";
import { ComingSoonNotify } from "@/components/coming-soon-notify-modal";
import { LaybyProductNote } from "@/components/layby-product-note";
import { useLocale } from "@/components/locale-provider";
import { currencySymbol } from "@/lib/i18n/currency";
import { hubName, subName } from "@/lib/i18n/labels";
import {
  buyableSizes,
  hasVisibleSizePicker,
  isLowStock,
  isSoldOut,
  pickerSizes,
  sizeDisplayLabel,
  sizeStock,
  stockLabel,
} from "@/lib/product-stock";
import { feedGroupId } from "@/lib/meta/ids";
import { trackMeta } from "@/lib/meta/pixel";
import { useCart } from "@/lib/stores/cart";
import { whatsappUrl } from "@/lib/site-contact";
import { SHIPPING_METHODS } from "@/lib/shipping";
import { cn } from "@/lib/utils";

export function ProductDetail({ product }: { product: Product }) {
  const buyable = buyableSizes(product);
  const visible = pickerSizes(product);
  // Only pick a size for the shopper when there is nothing to choose; otherwise they
  // must tap one, so nobody is sent a size 4 boot they never chose.
  const fallbackSize = buyable[0]?.size ?? product.sizes[0]?.size ?? "SKU";
  const mustChoose = hasVisibleSizePicker(product) && buyable.length > 1;
  const [picked, setSize] = useState<string | null>(mustChoose ? null : fallbackSize);
  const size = picked ?? "";
  const [qty, setQty] = useState(1);
  const add = useCart((s) => s.add);
  const { t, shelf, vatRate, market } = useLocale();
  const christmasLive = useChristmasLive();
  const giftBadge = christmasLive ? christmasProductBadge(product, market) : null;
  const selected = product.sizes.find((s) => s.size === size);
  const stock = picked ? sizeStock(product, size) : Math.max(...buyable.map((row) => row.stock), 0);
  const soldOut = isSoldOut(product);
  const catName = hubName(product.category, t);
  const title = productHeading(product) + (packTitleSuffix(product, t) ?? "");
  const assortment = getAssortment(product);
  const packView = clientAssortment(product);
  const recordedPack = isRecordedApparelPack(product);
  const recordedContents = recordedPackContents(product);
  const packContents =
    recordedContents ? shoeTextForMarket(product, recordedContents, market) : recordedContents;
  const details = productDescription(product, { t, market });
  const showPicker = hasVisibleSizePicker(product);
  const assortmentPicker =
    visible.length > 0 && visible.every((row) => surtidoSizeLabel(product, row.size, t));
  const unitLabel = picked ? sizeDisplayLabel(size, t, market) : t("product.chooseSize");
  const deliveryFrom = SHIPPING_METHODS.find((m) => m.id === "standard")?.cost ?? 100;
  const askUrl = whatsappUrl(t("product.whatsappAsk", { title: productHeading(product), code: product.code }));
  const symbol = currencySymbol(market);

  useEffect(() => {
    trackMeta("ViewContent", {
      content_ids: [feedGroupId(product.code)],
      content_type: "product_group",
      content_name: product.displayName || product.name,
      content_category: product.category,
      currency: "NAD",
      value: product.unitPrice || product.price,
    });
  }, [product.category, product.code, product.displayName, product.name, product.price, product.unitPrice]);

  function addToBag() {
    if (!picked) {
      toast.error(t("product.chooseSizeFirst"));
      document.getElementById("pdp-sizes")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (soldOut || stock <= 0) {
      toast.error(t("product.soldOutPiece"));
      return;
    }
    const result = add(product, size, qty);
    if (result.ok) toast.success(t(result.messageKey, result.values));
    else toast.error(t(result.messageKey, result.values));
  }

  const actions = (
    <>
      <QtyStepper
        value={qty}
        max={Math.max(stock, 1)}
        onChange={setQty}
        className="shrink-0"
      />
      <Button
        size="lg"
        onClick={addToBag}
        disabled={soldOut || stock === 0}
        className="min-w-0 w-full sm:w-auto sm:min-w-48 sm:flex-1"
      >
        {soldOut ? (product.comingSoon ? t("common.comingSoon") : t("product.soldOut")) : t("common.addToBag")}
      </Button>
    </>
  );

  return (
    <div className="grid min-w-0 gap-8 lg:grid-cols-2 lg:items-start lg:gap-12 xl:grid-cols-[minmax(0,36rem)_minmax(0,1fr)] xl:gap-16">
      <div className="min-w-0">
        <ProductGallery product={product} />
      </div>
      <div className="pdp-type min-w-0 max-w-full lg:sticky lg:top-28 lg:pt-2">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-[11px] font-medium uppercase tracking-normal text-[var(--accent)] sm:tracking-[0.14em]">
            {catName}
            <span className="text-ink/25"> / </span>
            {subName(product.subcategory, t)}
          </p>
          {giftBadge ? <ChristmasCardBadge badge={giftBadge} /> : null}
        </div>
        <div className="mt-4 flex items-start justify-between gap-3">
          <h1 className="min-w-0 break-words font-[family-name:var(--font-oswald)] text-3xl uppercase leading-tight tracking-normal text-ink sm:text-4xl">
            {title}
          </h1>
          <button
            type="button"
            className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--hover)] hover:text-ink"
            aria-label={t("product.share")}
            onClick={() => {
              void shareContent({
                title,
                text: title,
                url: typeof window !== "undefined" ? window.location.href : "",
              }).then((result) => {
                if (result === "copied") toast.success(t("product.copied"));
              });
            }}
          >
            <Share2 className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-3 text-[11px] tracking-normal text-[var(--muted-2)]">
          {t("product.codeLabel", { code: product.code })}
        </p>
        <div className="mt-6">
          <p className="price text-2xl font-semibold tracking-tight text-ink sm:text-[1.75rem]">
            {shelf(product.price)}
          </p>
          <p className="mt-1 text-[12px] text-[var(--muted)]">
            {t("product.inclVat", { rate: vatRate })}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <AssortmentBadge product={product} className="bg-[var(--text)] text-[var(--bg)]" />
            <AssortmentHint product={product} />
          </div>
          <p className="mt-2 text-sm text-[var(--muted)]">{stockLabel(product, t)}</p>
          <BlackFridayProductDeal product={product} />
          <ChristmasProductNote product={product} soldOut={soldOut || stock === 0} />
          {assortment?.isAssortment ? (
            <p className="mt-1 text-[12px] text-[var(--muted-2)]">
              {recordedPack && packView.pairCount && packView.pairCount > 1
                ? t("product.packNamedPdp", { n: packView.pairCount, symbol })
                : assortment.packSize === 10 && assortment.preserveSizes
                ? t("product.pack10", { symbol })
                : assortment.kind === "assortment"
                  ? packView.pairCount && packView.pairCount > 1
                    ? t("product.packAssortmentNamed", {
                        n: packView.pairCount,
                        unit: isFootwearSku(product) ? t("product.pairs") : t("product.pcs"),
                        symbol,
                      })
                    : t("product.packAssortmentPack", { symbol })
                  : assortment.kind === "multipack"
                    ? t("product.packMultipack", { symbol })
                    : assortment.kind === "pack"
                      ? assortment.packSize && assortment.packSize > 1
                        ? t("product.packNamedPdp", { n: assortment.packSize, symbol })
                        : t("product.packPdp", { symbol })
                      : assortment.kind === "wholesale-pack"
                        ? t("product.packWholesalePack", { symbol })
                        : assortment.packSize && assortment.packSize > 1
                          ? t("product.packNamedPdp", { n: assortment.packSize, symbol })
                          : t("product.packAssortment", { symbol })}
            </p>
          ) : null}
          {packContents ? (
            <p className="mt-1 text-sm text-[var(--muted)]">{packContents}</p>
          ) : null}
        </div>

        {showPicker ? (
          <div className="mt-8" id="pdp-sizes">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <p className="text-[11px] font-medium uppercase tracking-normal text-[var(--muted)]">
                {assortmentPicker ? t("product.assortment") : picked ? t("product.size") : t("product.chooseSize")}
              </p>
              <Link
                href="/size-guide"
                className="text-[12px] text-[var(--muted)] underline underline-offset-4 hover:text-ink"
              >
                {t("product.sizeGuide")}
              </Link>
            </div>
            <div className="flex flex-wrap gap-2">
              {visible.map((row) => (
                <button
                  key={row.size}
                  type="button"
                  disabled={row.stock === 0}
                  onClick={() => {
                    setSize(row.size);
                    setQty(1);
                  }}
                  className={cn(
                    "min-h-11 min-w-[2.75rem] rounded-full border px-3 text-[13px] font-medium tracking-normal transition-[border-color,background-color,color] duration-200 sm:min-w-11 sm:px-4 sm:text-sm sm:tracking-wide",
                    size === row.size
                      ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--on-accent)]"
                      : "border-[var(--border-strong)] text-ink hover:border-[var(--text)]",
                    row.stock === 0 && "cursor-not-allowed opacity-35",
                  )}
                >
                  {surtidoSizeLabel(product, row.size, t, market) ?? sizeDisplayLabel(row.size, t, market)}
                </button>
              ))}
            </div>
            {selected ? (
              <p className="mt-3 text-sm text-[var(--muted)]">
                {stock === 0
                  ? (product.comingSoon ? t("common.comingSoon") : t("product.soldOutSize"))
                  : isLowStock(stock)
                    ? t("product.limited", { stock })
                    : stockLabel(product, t)}
              </p>
            ) : null}
            <AssortmentCurves product={product} className="mt-4" />
          </div>
        ) : (
          <p className="mt-8 text-sm text-[var(--muted)]">
            {recordedPack && packView.pairCount && packView.pairCount > 1
              ? t("product.orderPackNamed", { n: packView.pairCount })
              : assortment?.packSize === 10 && assortment.preserveSizes
              ? t("product.orderPack10")
              : assortment?.kind === "assortment"
                ? packView.pairCount && packView.pairCount > 1
                  ? t("product.orderAssortmentNamed", { n: packView.pairCount })
                  : t("product.orderAssortment")
                : assortment?.kind === "multipack"
                  ? t("product.orderMultipack")
                  : assortment?.kind === "pack"
                    ? assortment.packSize && assortment.packSize > 1
                      ? t("product.orderPackNamed", { n: assortment.packSize })
                      : t("product.orderPack")
                    : assortment?.kind === "wholesale-pack"
                      ? t("product.orderWholesalePack")
                      : assortment?.packSize && assortment.packSize > 1
                        ? t("product.orderPackNamed", { n: assortment.packSize })
                        : assortment?.isAssortment
                          ? t("product.orderAssortment")
                          : /^ONE$/i.test(size)
                            ? t("product.orderOneSize")
                            : t("product.orderSku")}
          </p>
        )}

        <div className="mt-8 max-w-xl">
          <p className="text-[11px] font-medium uppercase tracking-normal text-[var(--muted)]">
            {t("product.details")}
          </p>
          <p className="mt-3 text-sm leading-7 text-[var(--muted)]">{details}</p>
        </div>

        <div className="mt-8 hidden gap-3 md:flex md:flex-row md:items-center">{actions}</div>
        {product.comingSoon && soldOut ? (
          <ComingSoonNotify
            productCode={product.code}
            productName={title}
            selectedSize={size}
          />
        ) : null}
        <LaybyProductNote product={product} soldOut={soldOut || stock === 0} />
        <ul className="mt-8 max-w-md space-y-1.5 text-sm leading-6 text-[var(--muted)]">
          <li>{t("product.deliveryLine", { amount: shelf(deliveryFrom) })}</li>
          <li>
            {t("product.returnsLine")}{" "}
            <Link href="/returns" className="underline underline-offset-4 hover:text-ink">
              {t("product.returnsLink")}
            </Link>
          </li>
          {market === "eu" ? <li>{t("product.pricedEur")}</li> : null}
        </ul>
        {askUrl ? (
          <a
            href={askUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full border border-[var(--border-strong)] px-4 text-sm font-medium text-ink hover:border-[var(--text)]"
          >
            <MessageCircle className="h-4 w-4" />
            {t("product.whatsappButton")}
          </a>
        ) : null}
      </div>

      <MobileBuyBar>
        <div className="pdp-type mx-auto flex max-w-[1440px] flex-col gap-2.5">
          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
            <p className="price text-base font-semibold">{shelf(product.price)}</p>
            <p className="text-[12px] font-medium text-[var(--muted)]">
              {soldOut ? (product.comingSoon ? t("common.comingSoon") : t("product.soldOut")) : unitLabel}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <QtyStepper
              value={qty}
              max={Math.max(stock, 1)}
              onChange={setQty}
              className="h-11 shrink-0 [&_button]:h-11 [&_button]:w-10"
            />
            <Button
              size="lg"
              onClick={addToBag}
              disabled={soldOut || stock === 0}
              className="h-11 min-w-0 flex-1 px-4 normal-case tracking-[normal]"
            >
              {soldOut ? (product.comingSoon ? t("common.comingSoon") : t("product.soldOut")) : t("common.addToBag")}
            </Button>
          </div>
        </div>
      </MobileBuyBar>
      <div className="h-32 md:hidden" />
    </div>
  );
}
