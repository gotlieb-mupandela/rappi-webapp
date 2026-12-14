"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useHydrated } from "@/lib/use-hydrated";
import { CatalogFilters } from "@/components/catalog-filters";
import { useT } from "@/components/locale-provider";
import { audienceName, hubName } from "@/lib/i18n/labels";
import { listingQueryFromSearchParams } from "@/lib/listing-query";
import type { ListingQuery, ListingResult } from "@/lib/listing-types";
import { canonicalSlug } from "@/lib/slug-aliases";

function queryFromLocation(): ListingQuery {
  if (typeof window === "undefined") return {};
  return listingQueryFromSearchParams(new URLSearchParams(window.location.search));
}

function apiParams(query: ListingQuery, categorySlug?: string, audienceSlug?: string) {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  const cat = categorySlug || query.cat;
  if (cat && cat !== "all") params.set("cat", cat);
  if (query.sub) params.set("sub", canonicalSlug(query.sub));
  if (query.group) params.set("group", canonicalSlug(query.group));
  if (query.size) params.set("size", query.size);
  if (query.max) params.set("max", query.max);
  const audience = audienceSlug || query.audience;
  if (audience && audience !== "all") params.set("audience", audience);
  if (query.page && Number(query.page) > 1) params.set("page", String(query.page));
  params.sort();
  return params.toString();
}

async function fetchListing(url: string, requireQuery: boolean): Promise<ListingResult> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`listing ${res.status}`);
  const data = await res.json();
  if (requireQuery) return data.listing as ListingResult;
  return {
    products: data.products,
    total: data.total,
    page: data.page,
    pageSize: data.pageSize,
    pageCount: data.pageCount,
    query: "",
    facets: data.facets,
  } as ListingResult;
}

const listingCache = new Map<string, ListingResult>();
const pending = new Map<string, Promise<ListingResult>>();

function loadListing(url: string, requireQuery: boolean) {
  const existing = pending.get(url);
  if (existing) return existing;
  const request = fetchListing(url, requireQuery)
    .then((result) => {
      if (listingCache.size >= 64) listingCache.delete(listingCache.keys().next().value!);
      listingCache.set(url, result);
      return result;
    })
    .finally(() => pending.delete(url));
  pending.set(url, request);
  return request;
}

export function CatalogBrowser({
  basePath,
  categorySlug,
  audienceSlug,
  requireQuery = false,
  grouped = true,
  showCategoryFilter = false,
  showAudienceFilter = true,
  showLayoutToggle,
  hideFilters = false,
  emptyTitle,
  emptyBody,
  emptyTitleKey,
  emptyBodyKey,
  emptyQuiet = false,
  emptyKind,
  emptySlug,
  emptyQuery,
  initialListing,
  initialQuery,
}: {
  basePath: string;
  categorySlug?: string;
  audienceSlug?: string;
  requireQuery?: boolean;
  grouped?: boolean;
  showCategoryFilter?: boolean;
  showAudienceFilter?: boolean;
  showLayoutToggle?: boolean;
  hideFilters?: boolean;
  emptyTitle?: string;
  emptyBody?: string;
  emptyTitleKey?: string;
  emptyBodyKey?: string;
  emptyQuiet?: boolean;
  emptyKind?: "audience" | "hub";
  emptySlug?: string;
  emptyQuery?: ReactNode;
  initialListing?: ListingResult;
  initialQuery?: ListingQuery;
}) {
  const t = useT();
  const ready = useHydrated();
  const [navigatedQuery, setQuery] = useState<ListingQuery | null>(null);
  const query = navigatedQuery ?? (ready ? queryFromLocation() : initialQuery ?? {});
  const [remote, setRemote] = useState<ListingResult | null>(null);


  useEffect(() => {
    const onPop = () => {
      setQuery(queryFromLocation());
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const hasQ = Boolean((query.q ?? "").trim());
  const params = apiParams(query, categorySlug, audienceSlug);
  const useInitial =
    !requireQuery &&
    Boolean(initialListing) &&
    params === apiParams(initialQuery ?? {}, categorySlug, audienceSlug);
  const endpoint = requireQuery ? "/api/search" : "/api/catalog";
  const url = `${endpoint}?${params}`;
  const shouldFetch = ready && !useInitial && (!requireQuery || hasQ);

  useEffect(() => {
    if (!shouldFetch) return;
    if (listingCache.has(url)) return;
    let alive = true;
    loadListing(url, requireQuery)
      .then((result) => {
        if (alive) setRemote(result);
      })
      .catch(() => {
        if (alive && initialListing) setRemote(initialListing);
      });
    return () => {
      alive = false;
    };
  }, [shouldFetch, url, requireQuery, initialListing]);

  function onNavigate(href: string) {
    const next = new URL(href, window.location.origin);
    window.history.pushState(null, "", `${next.pathname}${next.search}`);
    setQuery(listingQueryFromSearchParams(next.searchParams));
  }

  if (requireQuery && ready && !hasQ) {
    return <>{emptyQuery}</>;
  }

  const listing = useInitial ? initialListing! : listingCache.get(url) ?? remote ?? (requireQuery ? null : initialListing ?? null);

  if (!listing) {
    return (
      <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-6 py-16 text-center">
        <p className="text-sm text-[var(--muted)]">{t("common.searching")}</p>
      </div>
    );
  }

  const note = listing.searchNote;
  return (
    <>
      {note ? (
        <p className="mb-5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm" role="status">
          {note.corrected && !note.closest ? (
            <>
              Showing results for <strong>{note.corrected}</strong>
            </>
          ) : (
            note.message
          )}
        </p>
      ) : null}
      <CatalogFilters
      listing={listing}
      query={query}
      audienceSlug={audienceSlug}
      categorySlug={categorySlug}
      basePath={basePath}
      grouped={grouped}
      showCategoryFilter={showCategoryFilter}
      showAudienceFilter={showAudienceFilter}
      showLayoutToggle={showLayoutToggle}
      hideFilters={hideFilters}
      emptyTitle={
        emptyTitleKey
          ? t(emptyTitleKey, {
              name:
                emptyKind === "audience" && emptySlug
                  ? audienceName(emptySlug, t).toLowerCase()
                  : emptyKind === "hub" && emptySlug
                    ? hubName(emptySlug, t).toLowerCase()
                    : "",
            })
          : emptyTitle
      }
      emptyBody={emptyBodyKey ? t(emptyBodyKey) : emptyBody}
      emptyQuiet={emptyQuiet}
      onNavigate={onNavigate}
      />
    </>
  );
}
