"use client";
import { useHydrated } from "@/lib/use-hydrated";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { FormEvent, Suspense, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Menu, Search, ShoppingBag, User, X } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { PineCornerPhoto, useChristmasLive } from "@/components/christmas-decor";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { useLocale } from "@/components/locale-provider";
import { CHRISTMAS_FILTERS, CHRISTMAS_PATH, christmasFilterLabel } from "@/lib/christmas";
import { AUDIENCES, CATEGORIES } from "@/lib/catalog";
import {
  jomaAccessoriesLinks,
  jomaAudienceLinks,
  jomaNewCollectionsLinks,
  jomaOfficialKitsLinks,
  jomaOutletLinks,
} from "@/lib/joma-nav-links";
import { useAuth } from "@/lib/stores/auth";
import { cartCount, useCart } from "@/lib/stores/cart";
import { CategorySubNav } from "@/components/category-sub-nav";
import { FolderSubNav } from "@/components/folder-sub-nav";
import { Input } from "@/components/ui/input";
import type { StorefrontTaxonomy } from "@/lib/listing-types";
import { cn } from "@/lib/utils";
import { retailLabel } from "@/lib/retail-label";

type NavKey =
  | "men"
  | "women"
  | "kids"
  | "shoes"
  | "teamwear"
  | "accessories"
  | "outlet"
  | "christmas"
  | "newCollections";

type UnderLink = { href: string; label: string };

/** Same routes and labels as the site footer legal list. */
const LEGAL_MENU_LINKS = [
  { href: "/privacy", labelKey: "footer.privacy" },
  { href: "/terms", labelKey: "footer.terms" },
  { href: "/returns", labelKey: "footer.returns" },
] as const;

/** Part B Accessories dropdown — folder-backed destinations (shared with landing). */
const JOMA_ACCESSORIES_LINKS: UnderLink[] = jomaAccessoriesLinks();

export function SiteHeader({ taxonomy }: { taxonomy: StorefrontTaxonomy }) {
  const pathname = usePathname();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [hoveredNav, setHoveredNav] = useState<NavKey | null>(null);
  const [mobileSection, setMobileSection] = useState<NavKey | null>(null);
  const ready = useHydrated();
  const christmasLive = useChristmasLive();
  const accountRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const hoverCloseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { t, market } = useLocale();
  const lines = useCart((s) => s.lines);
  const user = useAuth((s) => s.user);
  const logout = useAuth((s) => s.logout);
  const count = cartCount(lines);


  const [previousPathname, setPreviousPathname] = useState(pathname);
  if (previousPathname !== pathname) {
    setPreviousPathname(pathname);
    setOpen(false);
    setSearchOpen(false);
    setAccountOpen(false);
    setHoveredNav(null);
    setMobileSection(null);
  }

  useEffect(() => {
    if (!open) return;
    const { body, documentElement } = document;
    const scrollY = window.scrollY;
    const prevHtmlOverflow = documentElement.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyPosition = body.style.position;
    const prevBodyTop = body.style.top;
    const prevBodyLeft = body.style.left;
    const prevBodyRight = body.style.right;
    const prevBodyWidth = body.style.width;
    documentElement.style.overflow = "hidden";
    body.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    return () => {
      documentElement.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      body.style.position = prevBodyPosition;
      body.style.top = prevBodyTop;
      body.style.left = prevBodyLeft;
      body.style.right = prevBodyRight;
      body.style.width = prevBodyWidth;
      window.scrollTo({ top: scrollY, left: 0, behavior: "instant" });
    };
  }, [open]);

  useEffect(() => {
    function onPointer(e: Event) {
      const target = e.target as Node;
      if (!accountRef.current?.contains(target)) setAccountOpen(false);
      if (!searchRef.current?.contains(target)) setSearchOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setAccountOpen(false);
        setOpen(false);
        setSearchOpen(false);
        setHoveredNav(null);
      }
    }
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (hoverCloseTimer.current) clearTimeout(hoverCloseTimer.current);
    };
  }, []);

  function openUnderNav(key: NavKey) {
    if (hoverCloseTimer.current) clearTimeout(hoverCloseTimer.current);
    setHoveredNav(key);
    setSearchOpen(false);
    setAccountOpen(false);
  }

  function scheduleCloseUnderNav() {
    if (hoverCloseTimer.current) clearTimeout(hoverCloseTimer.current);
    hoverCloseTimer.current = setTimeout(() => setHoveredNav(null), 120);
  }

  function onSearch(e: FormEvent) {
    e.preventDefault();
    const query = q.trim();
    router.push(query ? `/search?q=${encodeURIComponent(query)}` : "/search");
    setOpen(false);
    setSearchOpen(false);
  }

  const activeSlug = CATEGORIES.find(
    (c) => pathname === `/category/${c.slug}` || pathname.startsWith(`/shop/${c.slug}`),
  )?.slug;
  const activeAudience = AUDIENCES.find((a) => pathname.startsWith(`/shop/${a.slug}`))?.slug;

  const catalogNav: Array<{
    key: NavKey;
    href: string;
    label: string;
    active: boolean;
    accent?: boolean;
  }> = [
    { key: "men", href: "/shop/men", label: t("nav.man"), active: activeAudience === "men" },
    { key: "women", href: "/shop/women", label: t("nav.woman"), active: activeAudience === "women" },
    { key: "kids", href: "/shop/kids", label: t("nav.children"), active: activeAudience === "kids" },
    {
      key: "shoes",
      href: "/shop/shoes",
      label: t("nav.footwear"),
      active: activeSlug === "shoes",
    },
    {
      key: "teamwear",
      href: "/teamwear?view=kits",
      label: t("nav.officialKits"),
      active: pathname.startsWith("/teamwear") || activeSlug === "teampro-2026",
    },
    {
      key: "accessories",
      href: "/shop/balls-bags",
      label: t("nav.accessories"),
      active: activeSlug === "balls-bags",
    },
    {
      key: "outlet",
      href: "/promotions",
      label: t("nav.outlet"),
      active: pathname === "/promotions",
    },
    ...(christmasLive
      ? [
          {
            key: "christmas" as const,
            href: CHRISTMAS_PATH,
            label: t("nav.christmasGifts"),
            active: pathname === CHRISTMAS_PATH,
            accent: true,
          },
        ]
      : []),
    {
      key: "newCollections",
      href: "/new-collections-2027",
      label: "New collections 2027",
      active: pathname.startsWith("/new-collections-2027"),
      accent: true,
    },
  ];

  const underLinksByKey: Record<NavKey, UnderLink[]> = {
    men: jomaAudienceLinks("men"),
    women: jomaAudienceLinks("women"),
    kids: [
      { label: "1-4 years", href: "/shop/kids?group=kids-1-4" },
      { label: "6-10 years", href: "/shop/kids?group=kids-6-10" },
      { label: "12-14 year boy", href: "/shop/kids?group=kids-12-14-boy" },
      { label: "12-14 year girl", href: "/shop/kids?group=kids-12-14-girl" },
    ],
    shoes: [
      { label: "Man", href: "/shop/shoes?audience=men" },
      { label: "Woman", href: "/shop/shoes?audience=women" },
      { label: "Junior", href: "/shop/shoes?audience=kids" },
      { label: "Outlet", href: "/shop/shoes?group=footwear-outlet" },
    ],
    teamwear: jomaOfficialKitsLinks(),
    accessories: JOMA_ACCESSORIES_LINKS,
    outlet: jomaOutletLinks(),
    christmas: CHRISTMAS_FILTERS.map((f) => ({
      label: christmasFilterLabel(f, market),
      href: f.id === "all" ? CHRISTMAS_PATH : `${CHRISTMAS_PATH}?filter=${f.id}`,
    })),
    newCollections: jomaNewCollectionsLinks(),
  };

  const iconBtn =
    "flex h-11 w-11 items-center justify-center text-[var(--text)] transition-colors hover:bg-[var(--accent-muted)]";
  /** Bar is h-16 below lg. --header-h jumps to 4.5rem at 640px and would leave a hole. */
  const mobileBarOffset = "calc(4rem + env(safe-area-inset-top))";
  const accountMenuRow =
    "flex min-h-11 w-full items-center whitespace-nowrap bg-white px-4 text-left text-xs font-semibold uppercase tracking-wider text-neutral-900 hover:bg-neutral-50";
  const accountLegalRow =
    "flex min-h-11 w-full items-center whitespace-nowrap bg-white px-4 text-left text-xs font-semibold uppercase tracking-wider text-neutral-500 hover:bg-neutral-50 hover:text-neutral-900";

  return (
    <>
      {open ? (
        <div
          className="lg:hidden"
          style={{ height: mobileBarOffset }}
          aria-hidden
        />
      ) : null}
      <header
        className={cn(
          "relative border-b border-black/10 bg-white pt-[env(safe-area-inset-top)] text-neutral-900",
          open ? "fixed inset-x-0 top-0 z-[100]" : "sticky top-0 z-50",
        )}
      >
        {christmasLive ? (
          <>
            <PineCornerPhoto
              side="left"
              className="absolute left-0 top-0 z-0 hidden h-12 w-auto opacity-95 xl:block"
            />
            <PineCornerPhoto
              side="right"
              className="absolute right-0 top-0 z-0 hidden h-12 w-auto opacity-95 xl:block"
            />
          </>
        ) : null}
        <div
          className={cn(
            "relative z-20 flex h-16 items-center px-4 sm:px-6 lg:h-[4.5rem] lg:px-8",
            christmasLive && "xl:px-16",
          )}
        >
          <button
            type="button"
            className={cn(iconBtn, "lg:hidden")}
            aria-label={open ? t("nav.closeMenu") : t("nav.openMenu")}
            aria-expanded={open}
            aria-controls="mobile-nav"
            onClick={() => {
              setSearchOpen(false);
              setOpen((current) => {
                const next = !current;
                setMobileSection(
                  next ? (catalogNav.find((item) => item.active)?.key ?? null) : null,
                );
                return next;
              });
            }}
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          <Link
            href="/"
            className="relative z-10 flex shrink-0 items-center"
            aria-label={t("nav.homeAria")}
            onMouseEnter={() => setHoveredNav(null)}
          >
            <BrandLogo
              className={
                christmasLive
                  ? "h-10 w-auto max-w-[9.5rem] sm:h-11 sm:max-w-[10.5rem]"
                  : "h-8 w-auto max-w-[8.5rem] sm:h-9 sm:max-w-[10rem]"
              }
              priority
            />
          </Link>

          <nav
            className="pointer-events-none absolute inset-x-0 hidden justify-center lg:flex"
            onMouseLeave={scheduleCloseUnderNav}
          >
            <ul className="pointer-events-auto flex items-center gap-x-0.5 xl:gap-x-1.5">
              {catalogNav.map((item) => {
                const menuOpen = hoveredNav === item.key;
                const links = underLinksByKey[item.key];
                return (
                  <li
                    key={item.key}
                    className="relative"
                    onMouseEnter={() => openUnderNav(item.key)}
                  >
                    <Link
                      href={item.href}
                      className={cn(
                        "block whitespace-nowrap px-1.5 py-2 text-[11.5px] font-bold uppercase tracking-[0.05em] transition-colors hover:bg-[var(--accent-muted)] xl:px-2 xl:text-[12px] xl:tracking-[0.06em]",
                        item.key === "christmas"
                          ? "text-[#c41e3a] hover:bg-[#c41e3a]/10"
                          : item.accent
                            ? "text-[var(--danger)]"
                            : "text-[var(--text)]",
                        (item.active || menuOpen) &&
                          (item.key === "christmas" ? "bg-[#c41e3a]/10" : "bg-[var(--accent-muted)]"),
                      )}
                      aria-expanded={menuOpen}
                      aria-haspopup={links.length > 0 ? "true" : undefined}
                    >
                      {retailLabel(item.label)}
                    </Link>
                    {menuOpen && links.length > 0 ? (
                      <div
                        role="menu"
                        className="absolute left-0 top-full z-[60] max-h-[min(70vh,28rem)] min-w-[15rem] overflow-y-auto border border-[var(--border)] bg-white py-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.1)]"
                        onMouseEnter={() => openUnderNav(item.key)}
                      >
                        {links.map((link, i) => (
                          <Link
                            key={`${item.key}-${i}-${link.href}-${link.label}`}
                            href={link.href}
                            role="menuitem"
                            onClick={() => setHoveredNav(null)}
                            className="block px-4 py-2.5 text-[13px] leading-snug text-[var(--text)] transition-colors hover:bg-[var(--accent-muted)]"
                          >
                            {retailLabel(link.label)}
                          </Link>
                        ))}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="z-10 ml-auto flex items-center sm:relative" onMouseEnter={() => setHoveredNav(null)}>
            {/* Phones: the search panel spans the header row, not the icon (it overflowed the left edge). */}
            <div className="sm:relative" ref={searchRef}>
              <button
                type="button"
                className={iconBtn}
                aria-label={searchOpen ? t("nav.closeSearch") : t("nav.search")}
                aria-expanded={searchOpen}
                onClick={() => {
                  setOpen(false);
                  setAccountOpen(false);
                  setHoveredNav(null);
                  setSearchOpen((v) => !v);
                }}
              >
                {searchOpen ? <X className="h-5 w-5" /> : <Search className="h-5 w-5" />}
              </button>
              {searchOpen ? (
                <form
                  onSubmit={onSearch}
                  className="absolute inset-x-0 top-full z-20 border-b border-black/10 bg-white px-4 py-3 shadow-[0_8px_16px_rgba(0,0,0,0.06)] sm:inset-x-auto sm:right-0 sm:mt-2 sm:w-80 sm:rounded-2xl sm:border sm:p-3"
                >
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                    <Input
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder={t("nav.searchPlaceholder")}
                      className="h-11 border-black/15 bg-white pl-10 text-base text-neutral-900 sm:h-10 sm:text-sm"
                      aria-label={t("nav.searchAria")}
                      type="search"
                      enterKeyHint="search"
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      autoFocus
                    />
                  </div>
                </form>
              ) : null}
            </div>
            <Link
              href="/cart"
              className="relative flex h-11 items-center gap-1.5 px-1.5 text-neutral-900 transition-colors hover:text-neutral-500"
              aria-label={t("nav.cart")}
            >
              <ShoppingBag className="h-5 w-5" />
              <span className="price min-w-4 text-[11px] font-medium tabular-nums">
                {ready ? String(count).padStart(2, "0") : "00"}
              </span>
            </Link>
            <div className="relative" ref={accountRef}>
              <button
                type="button"
                className={iconBtn}
                aria-label={t("nav.account")}
                aria-expanded={accountOpen}
                aria-haspopup="menu"
                onClick={() => {
                  setSearchOpen(false);
                  setHoveredNav(null);
                  setAccountOpen((v) => !v);
                }}
              >
                <User className="h-5 w-5" />
              </button>
              {accountOpen ? (
                <div
                  role="menu"
                  className="absolute right-0 top-full z-20 mt-2 w-max min-w-[18rem] overflow-hidden border border-black/10 bg-white py-1 text-neutral-900 shadow-sm"
                >
                  {ready && user ? (
                    <>
                      <Link href="/account" role="menuitem" className={accountMenuRow}>
                        {t("nav.account")}
                      </Link>
                      <Link href="/account/orders" role="menuitem" className={accountMenuRow}>
                        {t("nav.orders")}
                      </Link>
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          void logout();
                          setAccountOpen(false);
                          router.push("/");
                        }}
                        className={accountMenuRow}
                      >
                        {t("nav.logout")}
                      </button>
                    </>
                  ) : (
                    <Link href="/login" role="menuitem" className={accountMenuRow}>
                      {t("nav.signIn")}
                    </Link>
                  )}
                  <div className="my-1 border-t border-black/10" role="separator" />
                  {LEGAL_MENU_LINKS.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      role="menuitem"
                      className={accountLegalRow}
                    >
                      {t(item.labelKey)}
                    </Link>
                  ))}
                  <div className="mt-1 border-t border-black/10 px-3 py-3 [&_button]:flex-1">
                    <LocaleSwitcher className="h-11 w-full border-black/15 text-neutral-900 sm:h-11" />
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {!open ? (
          <Suspense fallback={null}>
            <CategorySubNav taxonomy={taxonomy} />
            <FolderSubNav />
          </Suspense>
        ) : null}
      </header>
      {ready && open
        ? createPortal(
            <div
              id="mobile-nav"
              role="dialog"
              aria-modal="true"
              aria-label={t("nav.openMenu")}
              className="fixed inset-x-0 bottom-0 z-[90] flex flex-col bg-white text-neutral-900 lg:hidden"
              style={{ top: mobileBarOffset }}
            >
              <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                <form onSubmit={onSearch} className="mb-5">
                  <Input
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder={t("nav.searchPlaceholderLong")}
                    className="h-11 border-black/15 bg-white text-base text-neutral-900"
                    aria-label={t("nav.searchAria")}
                    type="search"
                    enterKeyHint="search"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                  />
                </form>
                <ul className="grid gap-1">
                  {catalogNav.map((item) => {
                    const links = underLinksByKey[item.key];
                    const expanded = mobileSection === item.key;
                    const panelId = `mobile-section-${item.key}`;
                    return (
                      <li key={item.key}>
                        <div className="flex items-center">
                          <Link
                            href={item.href}
                            className={cn(
                              "flex min-h-11 flex-1 items-center px-2 text-xs font-semibold uppercase tracking-wider hover:bg-neutral-50",
                              item.key === "christmas" ? "text-[#c41e3a]" : "text-neutral-900",
                              item.active && (item.key === "christmas" ? "text-[#9f1239]" : "text-black"),
                            )}
                          >
                            {retailLabel(item.label)}
                          </Link>
                          {links.length > 0 ? (
                            <button
                              type="button"
                              className="flex h-11 w-11 shrink-0 items-center justify-center text-neutral-900 hover:bg-neutral-50"
                              aria-expanded={expanded}
                              aria-controls={panelId}
                              aria-label={retailLabel(item.label)}
                              onClick={() =>
                                setMobileSection((current) =>
                                  current === item.key ? null : item.key,
                                )
                              }
                            >
                              <ChevronDown
                                className={cn(
                                  "h-4 w-4 transition-transform",
                                  expanded && "rotate-180",
                                )}
                                aria-hidden
                              />
                            </button>
                          ) : null}
                        </div>
                        {expanded ? (
                          <ul
                            id={panelId}
                            className="mb-2 ml-3 grid gap-0.5 border-l border-black/10 pl-3"
                          >
                            <li>
                              <Link
                                href={item.href}
                                className="flex min-h-11 items-center text-[11px] uppercase tracking-wider text-neutral-600 hover:text-black"
                              >
                                {t("common.shopAll")}
                              </Link>
                            </li>
                            {links.map((link, i) => (
                              <li key={`${item.key}-${i}-${link.href}-${link.label}`}>
                                <Link
                                  href={link.href}
                                  className="flex min-h-11 items-center text-[11px] uppercase tracking-wider text-neutral-600 hover:text-black"
                                >
                                  {retailLabel(link.label)}
                                </Link>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
                <div className="mt-5 border-t border-black/10 pt-3">
                  <Link
                    href="/about"
                    className="flex min-h-11 items-center px-2 text-xs font-semibold uppercase tracking-wider text-neutral-900 hover:bg-neutral-50"
                  >
                    {t("footer.about")}
                  </Link>
                  <Link
                    href="/teamwear?view=quote"
                    className="mt-1 flex min-h-11 items-center justify-center border border-[var(--accent)] bg-[var(--accent)] px-3 text-center text-xs font-semibold uppercase tracking-wider text-[var(--on-accent)] hover:border-[var(--accent-bright)] hover:bg-[var(--accent-bright)]"
                  >
                    {t("home.teamwearCta")}
                  </Link>
                  <div
                    className={cn(
                      "mt-2 grid border border-black/15 bg-white",
                      user && "grid-cols-2",
                    )}
                  >
                    <Link
                      href={user ? "/account" : "/login"}
                      className={cn(
                        "flex min-h-11 items-center justify-center px-3 text-center text-xs font-semibold uppercase tracking-wider text-neutral-900 hover:bg-neutral-50",
                        user && "border-r border-black/15",
                      )}
                    >
                      {user ? t("nav.myAccount") : t("nav.signIn")}
                    </Link>
                    {user ? (
                      <button
                        type="button"
                        className="flex min-h-11 items-center justify-center px-3 text-center text-xs font-semibold uppercase tracking-wider text-neutral-900 hover:bg-neutral-50"
                        onClick={() => {
                          void logout().then(() => {
                            setOpen(false);
                            router.push("/");
                          });
                        }}
                      >
                        {t("nav.logout")}
                      </button>
                    ) : null}
                  </div>
                  <ul className="mt-3 border-t border-black/10 pt-1">
                    {LEGAL_MENU_LINKS.map((item) => (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          className="flex min-h-11 items-center px-2 text-[11px] font-medium uppercase tracking-wider text-neutral-500 hover:text-neutral-900"
                        >
                          {t(item.labelKey)}
                        </Link>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-1 border-t border-black/10 pt-3 [&_button]:h-11 [&_button]:min-h-11 [&_button]:flex-1 [&_button]:sm:h-11">
                    <LocaleSwitcher className="h-12 w-full border-black/15 bg-white text-neutral-900 sm:h-12" />
                  </div>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
