"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ProductGrid } from "@/components/product-grid";
import { ListingPagination } from "@/components/listing-pagination";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { listingHref, parseListingQuery } from "@/lib/listing-query";
import type { ListingQuery, ListingResult } from "@/lib/listing-types";
import { LayoutGrid, List } from "lucide-react";
import { cn } from "@/lib/utils";
import { useLocale } from "@/components/locale-provider";
import { convertToNad, convertFromNad, currencySymbol } from "@/lib/i18n/currency";
import { audienceName, hubName, subName } from "@/lib/i18n/labels";
import { marketShoeSize } from "@/lib/shoe-sizes";
import type { Market } from "@/lib/i18n/config";

/** NA shows Namibian sizes; EU sizes sharing one Namibian size become one chip ("43.5,44"). */
function sizeChips(sizes: string[], market: Market) {
  const chips: { label: string; value: string }[] = [];
  const byLabel = new Map<string, { label: string; value: string }>();
  for (const s of sizes) {
    const uk = marketShoeSize(s, market)?.uk;
    const label = uk ? `UK ${uk}` : s;
    const key = marketShoeSize(s, market) ? `shoe:${label}` : `raw:${s}`;
    const chip = byLabel.get(key);
    if (chip) chip.value += `,${s}`;
    else {
      const next = { label, value: s };
      byLabel.set(key, next);
      chips.push(next);
    }
  }
  return chips;
}

function asAll(value?: string) {
  return !value || value === "all" ? "all" : value;
}

export function CatalogFilters({
  listing,
  query,
  audienceSlug,
  categorySlug,
  basePath,
  grouped = true,
  showCategoryFilter = false,
  showAudienceFilter = true,
  emptyTitle,
  emptyBody,
  emptyQuiet = false,
  children,
  onNavigate,
  showLayoutToggle,
  /** Joma Soft Shell listing: full-width grid, no left filter rail. */
  hideFilters = false,
}: {
  listing: ListingResult;
  query?: ListingQuery;
  /** Audience the listing is scoped to (path or ?audience=). */
  audienceSlug?: string;
  categorySlug?: string;
  basePath: string;
  grouped?: boolean;
  showCategoryFilter?: boolean;
  showAudienceFilter?: boolean;
  emptyTitle?: string;
  emptyBody?: string;
  /** Joma empty leaf: keep the listing chrome, no filter-error box. */
  emptyQuiet?: boolean;
  children?: ReactNode;
  onNavigate?: (href: string) => void;
  showLayoutToggle?: boolean;
  hideFilters?: boolean;
}) {
  const router = useRouter();
  const { t, market } = useLocale();
  const parsed = parseListingQuery(query ?? {});
  const sub = asAll(parsed.sub);
  const group = asAll(parsed.group);
  const size = asAll(parsed.size);
  const maxPrice = parsed.max ?? "";
  const q = parsed.q ?? "";
  const cat = asAll(parsed.cat) !== "all" ? asAll(parsed.cat) : categorySlug ?? "all";
  const audience = asAll(parsed.audience);
  const [draftQ, setDraftQ] = useState(q);
  const [layout, setLayout] = useState<"grid" | "list">("grid");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const layoutToggle = showLayoutToggle ?? !children;

  const [previousQ, setPreviousQ] = useState(q);
  if (previousQ !== q) {
    setPreviousQ(q);
    setDraftQ(q);
  }

  function currentQuery(overrides: Partial<ListingQuery> = {}): ListingQuery {
    return {
      q,
      cat: cat !== "all" && cat !== categorySlug ? cat : undefined,
      sub: sub !== "all" ? sub : undefined,
      group: group !== "all" ? group : undefined,
      size: size !== "all" ? size : undefined,
      max: maxPrice || undefined,
      audience: audience !== "all" ? audience : undefined,
      page: parsed.page,
      ...overrides,
    };
  }

  function hrefWith(next: ListingQuery) {
    return listingHref(basePath, next, categorySlug);
  }

  function go(href: string) {
    if (onNavigate) {
      onNavigate(href);
      return;
    }
    startTransition(() => {
      router.push(href);
    });
  }

  function setParam(key: string, value: string, resetPage = true) {
    const next = currentQuery({
      [key]: !value || value === "all" ? undefined : value,
      ...(resetPage && key !== "page" ? { page: undefined } : {}),
    });
    go(hrefWith(next));
  }

  function pageHref(page: number) {
    return hrefWith(currentQuery({ page: page <= 1 ? undefined : page }));
  }

  return (
    <div
      className={cn(
        hideFilters
          ? "min-w-0"
          : "grid items-start gap-6 lg:grid-cols-[minmax(13.5rem,15rem)_minmax(0,1fr)] lg:gap-8 xl:gap-10",
      )}
    >
      {!hideFilters ? (
        <>
      <div className="lg:hidden">
        <Button
          type="button"
          variant="outline"
          className="w-full"
          onClick={() => setFiltersOpen((v) => !v)}
        >
          {filtersOpen ? t("filters.hide") : t("filters.filters")}
        </Button>
      </div>
      <aside
        className={cn(
          "space-y-7 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6",
          "lg:sticky lg:top-[calc(var(--header-h)+env(safe-area-inset-top)+0.75rem)] lg:max-h-[calc(100dvh-var(--header-h)-env(safe-area-inset-top)-1.5rem)] lg:overflow-y-auto lg:overscroll-contain",
          filtersOpen ? "block" : "hidden lg:block",
        )}
      >
        {showCategoryFilter ? (
          <FilterBlock title={t("filters.category")}>
            <FilterLink active={cat === "all"} onClick={() => setParam("cat", "all")}>
              {t("common.all")} ({listing.total})
            </FilterLink>
            {listing.facets.categories.map((c) => (
              <FilterLink
                key={c.slug}
                active={cat === c.slug}
                onClick={() => setParam("cat", c.slug)}
              >
                {hubName(c.slug, t)} ({c.count})
              </FilterLink>
            ))}
          </FilterBlock>
        ) : null}

        {showAudienceFilter && listing.facets.audiences.length > 0 ? (
          <FilterBlock title={t("filters.shopFor")}>
            <FilterLink active={audience === "all"} onClick={() => setParam("audience", "all")}>
              {t("common.all")} ({listing.total})
            </FilterLink>
            {listing.facets.audiences.map((a) => (
              <FilterLink
                key={a.slug}
                active={audience === a.slug}
                onClick={() => setParam("audience", a.slug)}
              >
                {audienceName(a.slug, t)} ({a.count})
              </FilterLink>
            ))}
          </FilterBlock>
        ) : null}

        {listing.facets.subs.length > 0 && listing.facets.subs.length <= 12 ? (
          <FilterBlock title={t("filters.type")}>
            <FilterLink active={sub === "all"} onClick={() => setParam("sub", "all")}>
              {t("common.all")} ({listing.total})
            </FilterLink>
            {listing.facets.subs.map((s) => (
              <FilterLink
                key={s.slug}
                active={sub === s.slug}
                onClick={() => setParam("sub", s.slug)}
              >
                {subName(s.slug, t)} ({s.count})
              </FilterLink>
            ))}
          </FilterBlock>
        ) : null}

        {listing.facets.sizes.length > 1 ? (
          <FilterBlock title={t("filters.size")}>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setParam("size", "all")}
                className={cn(
                  "inline-flex h-11 min-w-11 items-center justify-center rounded-full border px-3 text-xs font-medium uppercase tracking-wide transition-colors",
                  size === "all"
                    ? "border-[var(--accent)] text-[var(--accent)]"
                    : "border-[var(--border-strong)] text-[var(--muted)] hover:border-[var(--text)] hover:text-ink",
                )}
              >
                {t("common.all")}
              </button>
              {sizeChips(listing.facets.sizes, market).map((chip) => (
                <button
                  key={chip.value}
                  type="button"
                  onClick={() => setParam("size", chip.value)}
                  className={cn(
                    "inline-flex h-11 min-w-11 items-center justify-center rounded-full border px-3 text-xs font-medium uppercase tracking-wide transition-colors",
                    size === chip.value
                      ? "border-[var(--accent)] text-[var(--accent)]"
                      : "border-[var(--border-strong)] text-[var(--muted)] hover:border-[var(--text)] hover:text-ink",
                  )}
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </FilterBlock>
        ) : null}

        <FilterBlock title={t("filters.price")}>
          <Input
            key={`${market}-${maxPrice}`}
            type="number"
            min={0}
            step={market === "eu" ? "0.01" : "1"}
            placeholder={t("filters.maxPlaceholder", { symbol: currencySymbol(market) })}
            defaultValue={
              maxPrice
                ? String(convertFromNad(Number(maxPrice), market))
                : ""
            }
            onBlur={(e) => {
              const raw = e.target.value.trim();
              if (!raw) {
                setParam("max", "");
                return;
              }
              const display = Number(raw);
              if (!Number.isFinite(display)) return;
              setParam("max", String(convertToNad(display, market)));
            }}
          />
        </FilterBlock>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setParam("q", draftQ);
          }}
          className="space-y-2"
        >
          <Label>{t("filters.search")}</Label>
          <Input
            value={draftQ}
            onChange={(e) => setDraftQ(e.target.value)}
            placeholder={t("filters.codeOrName")}
          />
        </form>

        <Button
          variant="outline"
          size="sm"
          className="w-full"
          onClick={() => go(basePath)}
        >
          {t("filters.clear")}
        </Button>
      </aside>
        </>
      ) : null}

      <div className={cn("min-w-0 transition-opacity duration-300", pending && "opacity-50")}>
        {!hideFilters && listing.facets.subs.length > 1 && listing.facets.subs.length <= 12 ? (
          // Quick type pills (Jerseys, Shorts, Balls…) so shoppers can narrow any search without opening Filters.
          <div className="-mx-1 mb-4 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label={t("filters.type")}>
            {[{ slug: "all", count: 0 }, ...listing.facets.subs].map((s) => (
              <button
                key={s.slug}
                type="button"
                aria-pressed={sub === s.slug}
                onClick={() => setParam("sub", s.slug)}
                className={cn(
                  "inline-flex h-9 flex-none items-center gap-1 rounded-full px-3.5 text-[13px] font-medium transition-colors",
                  sub === s.slug ? "bg-neutral-900 text-white" : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200",
                )}
              >
                {s.slug === "all" ? t("common.all") : subName(s.slug, t)}
                {s.count ? <span className="opacity-60">{s.count}</span> : null}
              </button>
            ))}
          </div>
        ) : null}
        {layoutToggle ? (
          <div className={cn("mb-4 flex items-center gap-3", hideFilters ? "justify-end" : "justify-between")}>
            {!hideFilters ? (
              <p className="text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">
                <span className="font-semibold text-[var(--accent)]">
                  {t.plural("count.pieces", listing.total)}
                </span>
                {listing.pageCount > 1
                  ? t("filters.pageOf", { page: listing.page, pageCount: listing.pageCount })
                  : null}
              </p>
            ) : null}
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                aria-label={t("common.gridView")}
                onClick={() => setLayout("grid")}
                className={cn(
                  "flex h-11 w-11 items-center justify-center transition-colors",
                  layout === "grid" ? "text-[var(--accent)]" : "text-[var(--muted-2)] hover:text-ink",
                )}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label={t("common.listView")}
                onClick={() => setLayout("list")}
                className={cn(
                  "flex h-11 w-11 items-center justify-center transition-colors",
                  layout === "list" ? "text-[var(--accent)]" : "text-[var(--muted-2)] hover:text-ink",
                )}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        ) : null}
        {listing.total === 0 ? (
          emptyQuiet ? (
            <div className="min-h-[42vh]" />
          ) : (
            <div className="border border-[var(--border)] bg-[var(--bg-elevated)] px-6 py-20 text-center">
              <p className="font-[family-name:var(--font-display)] text-2xl font-bold uppercase tracking-wide text-ink">
                {emptyTitle ?? t("search.noProducts")}
              </p>
              <p className="mx-auto mt-3 max-w-sm text-sm text-[var(--muted)]">
                {emptyBody ?? t("search.noProductsBody")}
              </p>
            </div>
          )
        ) : (
          <>
            {children ?? (
              <ProductGrid
                products={listing.products}
                audience={
                  audienceSlug ||
                  query?.audience ||
                  /^\/shop\/(kids|women|men)(\/|$)/.exec(basePath)?.[1]
                }
                grouped={grouped}
                layout={layout}
                groupCounts={Object.fromEntries(
                  listing.facets.subs.map((s) => [s.slug, s.count]),
                )}
              />
            )}
            <ListingPagination
              page={listing.page}
              pageCount={listing.pageCount}
              hrefFor={pageHref}
              onNavigate={onNavigate}
            />
          </>
        )}
      </div>
    </div>
  );
}

function FilterBlock({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-3 text-xs font-semibold uppercase tracking-[0.16em] text-[var(--muted)]">
        {title}
      </p>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

function FilterLink({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "block min-h-11 w-full rounded-md py-2.5 pl-2 text-left text-xs uppercase tracking-[0.12em] transition-colors",
        active
          ? "border-l-2 border-[var(--accent)] pl-[6px] font-semibold text-[var(--accent)]"
          : "text-[var(--text-secondary)] hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}
