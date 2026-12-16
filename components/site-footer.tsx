"use client";

import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";
import {
  ChristmasFooterRibbon,
  ChristmasHolidayDispatchPill,
  ChristmasSnowWatermark,
  useChristmasLive,
} from "@/components/christmas-decor";
import { SiteSocial } from "@/components/site-social";
import { useLocale } from "@/components/locale-provider";
import { AUDIENCES, CATEGORIES, TAGLINE } from "@/lib/catalog";
import { CHRISTMAS_PATH } from "@/lib/christmas";
import { audienceName, hubName } from "@/lib/i18n/labels";

export function SiteFooter({
  categoryCounts,
}: {
  categoryCounts?: Record<string, number>;
}) {
  const { t, market } = useLocale();
  const christmasLive = useChristmasLive();
  const tagline =
    t("home.tagline") === "home.tagline" ? TAGLINE : t("home.tagline");
  const shopLinks = [
    ...(christmasLive
      ? [{ href: CHRISTMAS_PATH, label: t("nav.christmasGifts"), festive: true as const }]
      : []),
    ...AUDIENCES.map((a) => ({
      href: `/shop/${a.slug}`,
      label: audienceName(a.slug, t),
      festive: false as const,
    })),
    ...CATEGORIES.filter((c) => !categoryCounts || (categoryCounts[c.slug] ?? 0) > 0)
      .slice(0, 4)
      .map((c) => ({
        href: `/category/${c.slug}`,
        label: hubName(c.slug, t),
        festive: false as const,
      })),
  ];
  const accountLinks = [
    { href: "/login", label: t("footer.login") },
    { href: "/account/orders", label: t("footer.orders") },
    { href: "/cart", label: t("footer.cart") },
    { href: "/teamwear", label: t("home.teamwearEyebrow") },
    { href: "/store", label: t("footer.findStore") },
    { href: "/about", label: t("footer.about") },
    { href: "/privacy", label: t("footer.privacy") },
    { href: "/terms", label: t("footer.terms") },
    { href: "/layby-terms", label: t("footer.laybyTerms") },
    { href: "/returns", label: t("footer.returns") },
  ];

  return (
    <footer className="relative mt-auto overflow-hidden border-t border-[var(--border)] bg-[var(--footer-bg)]">
      <ChristmasFooterRibbon />
      {christmasLive ? (
        <ChristmasSnowWatermark className="absolute bottom-10 right-4 hidden h-28 w-28 text-[#0f2d1e]/[0.07] md:block" />
      ) : null}
      <div className="page-shell relative z-10 pb-6 pt-8 sm:pb-7 sm:pt-9">
        <div className="grid gap-6 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)] md:items-start md:gap-8">
          <div className="min-w-0">
            <BrandLogo className="h-11 w-auto sm:h-12" />
            <p className="mt-2 text-[10px] font-semibold uppercase tracking-[0.2em] text-[var(--muted)]">
              {tagline}
            </p>
            <p className="mt-2 max-w-sm text-xs leading-5 text-[var(--muted)]">
              {market === "eu" ? t("footer.blurbEur") : t("footer.blurbNad")}
            </p>
            <SiteSocial variant="icons" className="mt-3" />
            <ChristmasHolidayDispatchPill />
          </div>

          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--text-secondary)]">
              {t("footer.shop")}
            </p>
            <ul className="mt-2.5 columns-2 gap-x-6 space-y-1.5 text-xs">
              {shopLinks.map((link) => (
                <li key={link.href} className="break-inside-avoid">
                  <Link
                    href={link.href}
                    className={
                      link.festive
                        ? "font-semibold text-[#c41e3a] transition-colors hover:text-[#9f1239]"
                        : "text-[var(--muted)] transition-colors hover:text-[var(--accent)]"
                    }
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--text-secondary)]">
              {t("footer.account")}
            </p>
            <ul className="mt-2.5 space-y-1.5 text-xs">
              {accountLinks.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="text-[var(--muted)] transition-colors hover:text-[var(--accent)]"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      <div className="border-t border-[var(--border)] bg-white/60">
        <div className="page-shell flex flex-col gap-1 py-2.5 text-[10px] tracking-wide text-[var(--muted-2)] sm:flex-row sm:items-center sm:justify-between">
          <p>{t("footer.legal")}</p>
          <p className="uppercase tracking-[0.14em] text-[var(--muted)]">RAPPI SPORTS HUB</p>
        </div>
      </div>
    </footer>
  );
}
