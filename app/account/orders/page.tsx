"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Package } from "lucide-react";
import { AccountFrame } from "@/components/account-frame";
import { EmptyCard, PageHeader, SkeletonCard } from "@/components/account-ui";
import { useLocale } from "@/components/locale-provider";
import { OrderCard } from "@/components/account-order-card";
import { useAuth } from "@/lib/stores/auth";
import { useOrders } from "@/lib/stores/orders";
import type { Order } from "@/lib/types";
import { cn } from "@/lib/utils";

const FILTERS = ["all", "active", "done", "cancelled"] as const;
type Filter = (typeof FILTERS)[number];
const FILTER_LABEL: Record<Filter, string> = {
  all: "dash.filterAll",
  active: "dash.filterActive",
  done: "dash.filterDone",
  cancelled: "dash.filterCancelled",
};

function inFilter(order: Order, filter: Filter) {
  if (filter === "all") return true;
  if (filter === "done") return order.status === "delivered";
  if (filter === "cancelled") return order.status === "cancelled";
  return order.status !== "delivered" && order.status !== "cancelled";
}

export default function OrdersPage() {
  const user = useAuth((s) => s.user);
  const orders = useOrders((s) => s.orders);
  const syncRemote = useOrders((s) => s.syncRemote);
  const { t } = useLocale();
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await syncRemote();
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [syncRemote]);

  // Show every order saved on this device, plus anything pulled from Supabase.
  // Do not filter by login email — the checkout email can differ from the signed-in account.
  const visible = useMemo(() => orders.filter((o) => inFilter(o, filter)), [orders, filter]);

  if (!user) {
    return (
      <div className="page-shell py-16 text-center">
        <div className="mx-auto w-full min-w-0 max-w-lg">
          <h1 className="text-3xl font-semibold tracking-[-0.03em]">{t("account.orders")}</h1>
          <p className="mt-3 text-sm text-neutral-500">{t("account.ordersSignIn")}</p>
          <Link
            href="/login"
            className="mt-6 inline-flex h-11 items-center rounded-full bg-black px-6 text-sm font-semibold text-white"
          >
            {t("nav.signIn")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <AccountFrame
      section="orders"
    >
      <div className="flex min-w-0 flex-col gap-6 sm:gap-7">
        <PageHeader title={t("account.orders")} subtitle={t("account.ordersHint")} />

        {orders.length > 0 ? (
          <div
            role="group"
            aria-label={t("account.status")}
            className="-mx-1 flex w-full max-w-full gap-1 self-start overflow-x-auto rounded-full bg-[#eceeea] p-[3px] sm:w-auto"
          >
            {FILTERS.map((f) => {
              const n = orders.filter((o) => inFilter(o, f)).length;
              return (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filter === f}
                  onClick={() => setFilter(f)}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-[13.5px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/70",
                    filter === f ? "bg-white text-black shadow-[0_1px_3px_rgba(0,0,0,0.12)]" : "text-[#727772] hover:text-black",
                  )}
                >
                  {t(FILTER_LABEL[f])}
                  <span className={cn("text-xs tabular-nums", filter === f ? "text-[#3a8c18]" : "text-[#a4a9a3]")}>{n}</span>
                </button>
              );
            })}
          </div>
        ) : null}

        {loading && orders.length === 0 ? (
          <SkeletonCard lines={3} />
        ) : orders.length === 0 ? (
          <EmptyCard
            icon={<Package />}
            title={t("account.noOrders")}
            body={t("account.noOrdersHint")}
            href="/catalog"
            cta={t("common.browseCatalog")}
          />
        ) : visible.length === 0 ? (
          <EmptyCard title={t("dash.noMatch")} />
        ) : (
          <ul className="flex w-full min-w-0 flex-col gap-5">
            {visible.map((order) => (
              <OrderCard key={order.id} order={order} />
            ))}
          </ul>
        )}
      </div>
    </AccountFrame>
  );
}
