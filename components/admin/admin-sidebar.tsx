"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  Blocks,
  LayoutDashboard,
  LogOut,
  Megaphone,
  RefreshCw,
  Menu,
  Package,
  Percent,
  Settings2,
  ShoppingBag,
  Truck,
  Users,
  ClipboardList,
  Store,
  Wallet,
  X,
  Inbox,
} from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

const NAV = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/admin/products", label: "Products", icon: Package },
  { href: "/admin/orders", label: "Orders", icon: ShoppingBag },
  { href: "/admin/laybys", label: "Laybys", icon: Wallet },
  { href: "/admin/customers", label: "Customers", icon: Users },
  { href: "/admin/requests", label: "Requests", icon: Inbox },
  { href: "/admin/quotes", label: "Quotes", icon: ClipboardList },
  { href: "/admin/content", label: "Content", icon: Settings2 },
  { href: "/admin/shipping", label: "Shipping", icon: Truck },
  { href: "/admin/discounts", label: "Discounts", icon: Percent },
  { href: "/admin/creators", label: "Creators", icon: Megaphone },
  { href: "/admin/opening", label: "Opening leads", icon: Store },
  { href: "/admin/odoo", label: "Odoo sync", icon: RefreshCw },
  { href: "/admin/mcp", label: "MCP server", icon: Blocks },
];

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Admin" className="flex flex-col gap-1 px-3 py-2">
      {NAV.map((item) => {
        const active = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname.startsWith(`${item.href}/`);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-[44px] items-center gap-3 rounded-[15px] px-3.5 text-[15px] tracking-[-0.012em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/70",
              active
                ? "bg-white font-semibold text-black shadow-[0_1px_2px_rgba(14,20,14,0.06),0_8px_20px_-6px_rgba(14,20,14,0.14)]"
                : "font-medium text-[#3a3e3a] hover:bg-black/[0.04]",
            )}
          >
            <Icon
              className={cn("h-5 w-5", active ? "text-[#3a8c18]" : "text-[#727772]")}
              strokeWidth={1.7}
              aria-hidden
            />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

function SidebarFooter({ onLogout }: { onLogout: () => void }) {
  return (
    <div className="mt-auto flex flex-col gap-1 border-t border-black/[0.07] p-3">
      <Link
        href="/"
        className="flex h-[44px] items-center gap-3 rounded-[15px] px-3.5 text-[15px] font-medium text-[#3a3e3a] transition-colors hover:bg-black/[0.04]"
      >
        <Store className="h-5 w-5 text-[#727772]" strokeWidth={1.7} aria-hidden />
        View storefront
      </Link>
      <button
        type="button"
        onClick={onLogout}
        className="flex h-[44px] w-full items-center gap-3 rounded-[15px] px-3.5 text-[15px] font-medium text-[#727772] transition-colors hover:bg-black/[0.04] hover:text-black"
      >
        <LogOut className="h-5 w-5" strokeWidth={1.7} aria-hidden />
        Sign out
      </button>
    </div>
  );
}

function Brand({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-3", className)}>
      <BrandLogo variant="mark" className="h-10 w-10" />
      <div className="min-w-0">
        <p className="text-[17px] font-semibold leading-tight tracking-[-0.02em] text-black">RAPPI Admin</p>
        <p className="text-[13px] leading-tight text-[#727772]">Back office</p>
      </div>
    </div>
  );
}

export function AdminSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  const [previousPathname, setPreviousPathname] = useState(pathname);
  if (previousPathname !== pathname) {
    setPreviousPathname(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  async function logout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/admin/login");
    router.refresh();
  }

  return (
    <>
      <header className="sticky top-0 z-30 flex items-center gap-3 bg-[#f3f4f1]/85 px-4 py-2.5 backdrop-blur-xl lg:hidden">
        <button
          type="button"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white shadow-[0_0_0_1px_rgba(14,20,14,0.05),0_6px_16px_-8px_rgba(14,20,14,0.2)]"
          aria-label={open ? "Close admin menu" : "Open admin menu"}
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
        <Brand />
      </header>

      {open ? (
        <button
          type="button"
          aria-label="Close admin menu"
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px] lg:hidden"
          onClick={() => setOpen(false)}
        />
      ) : null}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col overflow-y-auto bg-[#f3f4f1] shadow-2xl transition-transform duration-200 lg:static lg:z-auto lg:h-dvh lg:w-[264px] lg:max-w-none lg:translate-x-0 lg:shadow-none lg:sticky lg:top-0 lg:shrink-0",
          open ? "translate-x-0" : "-translate-x-full lg:translate-x-0",
        )}
      >
        <Brand className="px-6 pb-4 pt-7" />
        <NavLinks onNavigate={() => setOpen(false)} />
        <SidebarFooter onLogout={logout} />
      </aside>
    </>
  );
}
