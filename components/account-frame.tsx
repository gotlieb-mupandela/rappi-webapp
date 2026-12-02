"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Home, Link2, LogOut, Package, ShieldCheck, Wallet, type LucideIcon } from "lucide-react";
import { useT } from "@/components/locale-provider";
import { accountRole, displayName } from "@/lib/auth/session";
import { useAuth } from "@/lib/stores/auth";
import { useOrders } from "@/lib/stores/orders";
import { cn } from "@/lib/utils";

const NAV: readonly { id: string; href: string; label: string; icon: LucideIcon }[] = [
  { id: "account", href: "/account", label: "dash.overview", icon: Home },
  { id: "orders", href: "/account/orders", label: "account.orders", icon: Package },
  { id: "laybys", href: "/account/laybys", label: "layby.navLink", icon: Wallet },
  { id: "creator", href: "/account/creator", label: "creator.navLink", icon: Link2 },
];

export type AccountSection = "account" | "orders" | "laybys" | "creator";

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
  }
  return (parts[0]?.slice(0, 2) ?? "U").toUpperCase();
}

function SignOut({ className }: { className?: string }) {
  const logout = useAuth((s) => s.logout);
  const router = useRouter();
  const t = useT();
  return (
    <button
      type="button"
      onClick={() => {
        void logout().then(() => router.push("/"));
      }}
      className={cn(
        "flex items-center gap-3 text-[15px] font-medium text-[#727772] transition-colors hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/70",
        className,
      )}
    >
      <LogOut className="h-5 w-5" strokeWidth={1.7} aria-hidden />
      {t("account.logout")}
    </button>
  );
}

export function AccountFrame({
  section,
  laybysCount,
  children,
}: {
  section: AccountSection;
  laybysCount?: number;
  children: ReactNode;
}) {
  const user = useAuth((s) => s.user);
  const ordersCount = useOrders((s) => s.orders.length);
  const t = useT();

  if (!user) return null;

  const name = displayName(user);
  const isAdmin = accountRole(user.role) === "admin";

  const countFor = (id: string) => {
    if (id === "orders" && ordersCount > 0) return ordersCount;
    if (id === "laybys" && laybysCount != null && laybysCount > 0) return laybysCount;
    return null;
  };

  return (
    <div className="flex-1 bg-[#f3f4f1]">
      <div className="mx-auto w-full max-w-[1440px] px-4 pb-32 pt-8 sm:px-6 lg:px-10 lg:pb-14 lg:pt-9">
        <div className="flex min-w-0 flex-col gap-8 lg:grid lg:grid-cols-[248px_minmax(0,1fr)] lg:items-start lg:gap-10">
          <aside className="hidden lg:sticky lg:top-24 lg:block">
            <div className="flex items-center gap-3.5 px-2 pb-5">
              <div
                aria-hidden
                className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-[radial-gradient(120%_120%_at_20%_10%,#2a2f2a_0%,#0b0c0b_70%)] text-lg font-semibold text-white shadow-[0_0_0_3px_#f3f4f1,0_0_0_4.5px_var(--accent),0_8px_18px_-6px_rgba(0,0,0,0.4)]"
              >
                {initialsFor(name)}
              </div>
              <div className="min-w-0">
                <p className="truncate text-[17px] font-semibold tracking-[-0.02em] text-black">{name}</p>
                <p className="truncate text-[13px] text-[#727772]">{user.email}</p>
              </div>
            </div>

            <nav aria-label={t("account.myAccount")} className="flex flex-col gap-1">
              {NAV.map((item) => {
                const current = item.id === section;
                const badge = countFor(item.id);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    aria-current={current ? "page" : undefined}
                    className={cn(
                      "flex h-[46px] items-center gap-3 rounded-[15px] px-3.5 text-[15px] tracking-[-0.012em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/70",
                      current
                        ? "bg-white font-semibold text-black shadow-[0_1px_2px_rgba(14,20,14,0.06),0_8px_20px_-6px_rgba(14,20,14,0.14)]"
                        : "font-medium text-[#3a3e3a] hover:bg-black/[0.04]",
                    )}
                  >
                    <Icon
                      className={cn("h-5 w-5", current ? "text-[#3a8c18]" : "text-[#727772]")}
                      strokeWidth={1.7}
                      aria-hidden
                    />
                    {t(item.label)}
                    {badge !== null ? (
                      <span
                        className={cn(
                          "ml-auto grid h-[22px] min-w-6 place-items-center rounded-full px-2 text-[12.5px] font-semibold tabular-nums",
                          current ? "bg-[#e8f6df] text-[#1f5a0b]" : "bg-[#e8eae6] text-[#727772]",
                        )}
                      >
                        {badge}
                      </span>
                    ) : null}
                  </Link>
                );
              })}
              {isAdmin ? (
                <>
                  <hr className="mx-3.5 my-2.5 border-0 border-t border-black/[0.07]" />
                  <Link
                    href="/admin"
                    className="flex h-[46px] items-center gap-3 rounded-[15px] px-3.5 text-[15px] font-medium tracking-[-0.012em] text-[#3a3e3a] transition-colors hover:bg-black/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/70"
                  >
                    <ShieldCheck className="h-5 w-5 text-[#727772]" strokeWidth={1.7} aria-hidden />
                    {t("account.adminConsole")}
                  </Link>
                </>
              ) : null}
            </nav>

            <SignOut className="mt-6 h-[46px] w-full rounded-[15px] px-3.5 hover:bg-black/[0.04]" />
          </aside>

          <div className="min-w-0">{children}</div>

          <div className="flex flex-col gap-2 lg:hidden">
            {isAdmin ? (
              <Link
                href="/admin"
                className="flex h-[54px] items-center justify-center gap-2.5 rounded-[22px] bg-white text-[15px] font-semibold text-[#3a3e3a] shadow-[0_0_0_1px_rgba(14,20,14,0.04),0_12px_32px_-12px_rgba(14,20,14,0.1)]"
              >
                <ShieldCheck className="h-[18px] w-[18px]" strokeWidth={1.7} aria-hidden />
                {t("account.adminConsole")}
              </Link>
            ) : null}
            <SignOut className="h-[54px] w-full justify-center gap-2.5 rounded-[22px] bg-white text-[15px] font-semibold text-[#3a3e3a] shadow-[0_0_0_1px_rgba(14,20,14,0.04),0_12px_32px_-12px_rgba(14,20,14,0.1)]" />
          </div>
        </div>
      </div>

      <nav
        aria-label={t("account.myAccount")}
        className="fixed inset-x-4 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-40 grid h-[72px] grid-cols-4 gap-1 rounded-[36px] bg-white/80 p-[7px] shadow-[0_0_0_1px_rgba(14,20,14,0.05),0_2px_4px_rgba(14,20,14,0.05),0_18px_36px_-10px_rgba(14,20,14,0.25)] backdrop-blur-xl backdrop-saturate-150 lg:hidden"
      >
        {NAV.map((item) => {
          const current = item.id === section;
          const badge = countFor(item.id);
          const Icon = item.icon;
          return (
            <Link
              key={item.id}
              href={item.href}
              aria-current={current ? "page" : undefined}
              className={cn(
                "relative flex min-w-0 flex-col items-center justify-center gap-1 rounded-[29px] text-[11px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/70",
                current ? "bg-[#e8f6df] text-[#1f5a0b]" : "text-[#727772]",
              )}
            >
              <Icon
                className={cn("h-[23px] w-[23px]", current && "text-[#3a8c18]")}
                strokeWidth={current ? 2 : 1.7}
                aria-hidden
              />
              <span className="max-w-full truncate px-1">{t(item.label)}</span>
              {badge !== null ? (
                <span className="absolute right-[22%] top-1.5 grid h-[17px] min-w-[17px] place-items-center rounded-full bg-black px-1 text-[10px] font-semibold text-white ring-2 ring-white/90">
                  {badge}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
