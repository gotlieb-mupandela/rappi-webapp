"use client";

import { usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { BlackFridayStrip } from "@/components/black-friday";
import { NewYearTopStrip } from "@/components/new-year";
import { OpeningPopup } from "@/components/opening-popup";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { useT } from "@/components/locale-provider";
import type { StorefrontTaxonomy } from "@/lib/listing-types";

export function StorefrontChrome({
  children,
  taxonomy,
  categoryCounts,
}: {
  children: ReactNode;
  taxonomy: StorefrontTaxonomy;
  categoryCounts: Record<string, number>;
}) {
  const pathname = usePathname();
  const t = useT();
  const isAdmin = pathname?.startsWith("/admin");
  const isOAuth = pathname?.startsWith("/oauth");
  const isLogin = pathname === "/login";
  // Every shopper page gets the footer (contact, delivery, returns, store); only sign-in stays bare.
  const hideFooter = isLogin;

  // NOTE: no global listing-index prefetch — CatalogBrowser loads a slim
  // per-hub file only after the shopper uses filters or search.

  if (isAdmin || isOAuth) {
    return <>{children}</>;
  }

  return (
    <>
      <a href="#main" className="skip-link">
        {t("skip")}
      </a>
      <NewYearTopStrip />
      <BlackFridayStrip />
      <Suspense fallback={null}>
        <SiteHeader taxonomy={taxonomy} />
      </Suspense>
      <main id="main" key={pathname} className={isLogin ? "flex flex-1 flex-col" : "flex-1"}>
        {children}
      </main>
      {hideFooter ? null : <SiteFooter categoryCounts={categoryCounts} />}
      <OpeningPopup />
    </>
  );
}
