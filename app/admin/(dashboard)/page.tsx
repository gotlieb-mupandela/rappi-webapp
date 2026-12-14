import Link from "next/link";
import { ArrowRight, Boxes, Hourglass, PackageCheck, TriangleAlert, type LucideIcon } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { formatChargeNad, formatDate, formatPrice } from "@/lib/format";

export const metadata = { title: "Admin" };

const CARD =
  "rounded-[28px] bg-white shadow-[0_0_0_1px_rgba(14,20,14,0.04),0_1px_2px_rgba(14,20,14,0.04),0_12px_32px_-12px_rgba(14,20,14,0.1)]";

const PILL: Record<string, string> = {
  layby: "bg-[#e8f6df] text-[#1f5a0b]",
  reserved: "bg-[#fff1d6] text-[#8a5a00]",
  preparing: "bg-[#e6efff] text-[#1d4fb4]",
  shipped: "bg-[#e8f6df] text-[#1f5a0b]",
  delivered: "bg-[#eceeea] text-[#3a3e3a]",
  cancelled: "bg-[#fdebed] text-[#b3202f]",
};

function StatusPill({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full pl-2 pr-2.5 text-xs font-semibold capitalize ${PILL[status] ?? "bg-[#eceeea] text-[#3a3e3a]"}`}
    >
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-current" />
      {status}
    </span>
  );
}

type Stat = { label: string; value: number; href: string; icon: LucideIcon; tint: string; hint: string };

export default async function AdminDashboardPage() {
  const supabase = await createClient();

  const [
    { count: skuCount },
    { count: lowStock },
    { data: ordersByStatus },
    { data: recentOrders },
    { data: payoutRequests },
    { data: creatorStats },
  ] = await Promise.all([
    supabase.from("products").select("*", { count: "exact", head: true }),
    supabase
      .from("products")
      .select("*", { count: "exact", head: true })
      .gt("stock_qty", 0)
      .lt("stock_qty", 5),
    supabase.from("orders").select("status"),
    supabase
      .from("orders")
      .select("id, email, full_name, total, discount_code, discount_amount, status, created_at")
      .order("created_at", { ascending: false })
      .limit(8),
    supabase
      .from("creator_payout_requests")
      .select("id, creator_id, amount, created_at")
      .eq("status", "open")
      .order("created_at"),
    supabase.rpc("creator_stats"),
  ]);

  const requestCreatorIds = [...new Set((payoutRequests ?? []).map((r) => r.creator_id))];
  const { data: requestCreators } = requestCreatorIds.length
    ? await supabase.from("creators").select("id, name").in("id", requestCreatorIds)
    : { data: [] as { id: string; name: string }[] };
  const creatorName = new Map((requestCreators ?? []).map((c) => [c.id, c.name]));
  const creatorTotals = (creatorStats ?? []).reduce(
    (t, row) => ({ owed: t.owed + Number(row.approved), pending: t.pending + Number(row.pending) }),
    { owed: 0, pending: 0 },
  );

  const statusCounts = { reserved: 0, preparing: 0, shipped: 0, delivered: 0, cancelled: 0 };
  for (const row of ordersByStatus ?? []) {
    const s = row.status as keyof typeof statusCounts;
    if (s in statusCounts) statusCounts[s] += 1;
  }

  const stats: Stat[] = [
    {
      label: "SKUs",
      value: skuCount ?? 0,
      href: "/admin/products",
      icon: Boxes,
      tint: "bg-[#e8f6df] text-[#3a8c18]",
      hint: "In the catalog",
    },
    {
      label: "Low stock",
      value: lowStock ?? 0,
      href: "/admin/products?low=1",
      icon: TriangleAlert,
      tint: "bg-[#fdebed] text-[#c8283a]",
      hint: "Fewer than 5 left",
    },
    {
      label: "Reserved",
      value: statusCounts.reserved,
      href: "/admin/orders?status=reserved",
      icon: Hourglass,
      tint: "bg-[#fff1d6] text-[#8a5a00]",
      hint: "Waiting to be prepared",
    },
    {
      label: "Preparing",
      value: statusCounts.preparing,
      href: "/admin/orders?status=preparing",
      icon: PackageCheck,
      tint: "bg-[#e6efff] text-[#1d4fb4]",
      hint: "Being packed",
    },
  ];

  const orders = recentOrders ?? [];

  return (
    <div className="flex min-w-0 flex-col gap-7">
      <header>
        <h1 className="text-[31px] font-semibold leading-[1.1] tracking-[-0.035em] text-black lg:text-[42px]">
          Dashboard
        </h1>
        <p className="mt-2 text-[15px] text-[#727772]">Catalog, orders, and content for web + mobile.</p>
      </header>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {stats.map((c) => {
          const Icon = c.icon;
          return (
            <Link
              key={c.label}
              href={c.href}
              className={`${CARD} group relative block p-4 transition-shadow sm:p-6 hover:shadow-[0_0_0_1px_rgba(14,20,14,0.06),0_16px_40px_-12px_rgba(14,20,14,0.16)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/70`}
            >
              <div className="flex items-center justify-between">
                <span className={`grid h-11 w-11 place-items-center rounded-2xl ${c.tint}`}>
                  <Icon className="h-5 w-5" strokeWidth={1.8} aria-hidden />
                </span>
                <ArrowRight
                  className="h-5 w-5 text-[#a4a9a3] transition-transform group-hover:translate-x-0.5 group-hover:text-black"
                  aria-hidden
                />
              </div>
              <p className="mt-4 text-[13.5px] font-medium sm:mt-5 text-[#727772]">{c.label}</p>
              <p className="mt-0.5 text-[32px] font-semibold leading-none sm:text-[40px] tracking-[-0.04em] tabular-nums text-black">
                {c.value}
              </p>
              <p className="mt-2 text-[13px] text-[#727772]">{c.hint}</p>
            </Link>
          );
        })}
      </div>

      <section className={`${CARD} p-5 sm:p-7`}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-[19px] font-semibold tracking-[-0.025em]">Creator payouts</h2>
            <p className="mt-1 text-[13px] text-[#727772]">
              {formatChargeNad(creatorTotals.owed)} owed now · {formatChargeNad(creatorTotals.pending)} pending (returns window)
            </p>
          </div>
          <Link
            href="/admin/creators"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#f1f2ef] px-4 text-[13px] font-semibold text-black transition-colors hover:bg-[#e8eae6]"
          >
            Creators
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </div>
        {payoutRequests?.length ? (
          <ul className="divide-y divide-black/[0.06]">
            {payoutRequests.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/admin/creators/${r.creator_id}`}
                  className="flex items-center justify-between gap-3 rounded-xl px-2 py-3 transition-colors hover:bg-[#f7f8f5]"
                >
                  <span>
                    <span className="block text-[15px] font-semibold">{creatorName.get(r.creator_id) ?? "Creator"}</span>
                    <span className="block text-[13px] text-[#727772]">Asked to be paid · {formatDate(r.created_at)}</span>
                  </span>
                  <span className="text-[17px] font-semibold tabular-nums">{formatChargeNad(Number(r.amount))}</span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-[20px] bg-[#f7f8f5] px-4 py-5 text-center text-[14px] text-[#727772]">No payout requests.</p>
        )}
      </section>

      <section className={`${CARD} p-5 sm:p-7`}>
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 className="text-[19px] font-semibold tracking-[-0.025em]">Recent orders</h2>
          <Link
            href="/admin/orders"
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#f1f2ef] px-4 text-[13px] font-semibold text-black transition-colors hover:bg-[#e8eae6]"
          >
            View all
            <ArrowRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </div>

        {orders.length === 0 ? (
          <p className="rounded-[20px] bg-[#f7f8f5] px-4 py-10 text-center text-[15px] text-[#727772]">
            No orders yet.
          </p>
        ) : (
          <>
            <ul className="flex flex-col gap-2.5 md:hidden">
              {orders.map((o) => (
                <li key={o.id}>
                  <Link
                    href={`/admin/orders/${o.id}`}
                    className="block rounded-[20px] bg-[#f7f8f5] p-4 transition-colors hover:bg-[#f1f2ef]"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="break-all font-mono text-sm font-semibold">{o.id}</p>
                      <StatusPill status={o.status} />
                    </div>
                    <p className="mt-1.5 text-sm font-medium">{o.full_name}</p>
                    <p className="break-all text-xs text-[#727772]">{o.email}</p>
                    <div className="mt-3 flex items-end justify-between gap-3">
                      <p className="text-xs text-[#727772]">{formatDate(o.created_at)}</p>
                      <p className="text-right">
                        <span className="block text-[17px] font-semibold tracking-[-0.02em] tabular-nums">
                          {formatPrice(Number(o.total))}
                        </span>
                        {Number(o.discount_amount) > 0 && o.discount_code ? (
                          <span className="block text-xs text-[#727772]">{o.discount_code}</span>
                        ) : null}
                      </p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="text-[12.5px] font-medium text-[#727772]">
                  <tr>
                    <th className="px-4 pb-3 font-medium">Order</th>
                    <th className="px-4 pb-3 font-medium">Customer</th>
                    <th className="px-4 pb-3 font-medium">Total</th>
                    <th className="px-4 pb-3 font-medium">Status</th>
                    <th className="px-4 pb-3 font-medium">When</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map((o) => (
                    <tr
                      key={o.id}
                      className="border-t border-black/[0.06] transition-colors hover:bg-[#f7f8f5]"
                    >
                      <td className="px-4 py-3.5">
                        <Link
                          href={`/admin/orders/${o.id}`}
                          className="font-mono font-semibold text-[#1f5a0b] hover:underline"
                        >
                          {o.id}
                        </Link>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="font-medium">{o.full_name}</p>
                        <p className="text-xs text-[#727772]">{o.email}</p>
                      </td>
                      <td className="px-4 py-3.5 tabular-nums">
                        <span className="font-semibold">{formatPrice(Number(o.total))}</span>
                        {Number(o.discount_amount) > 0 && o.discount_code ? (
                          <p className="text-xs text-[#727772]">{o.discount_code}</p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5">
                        <StatusPill status={o.status} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3.5 text-[#727772]">{formatDate(o.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
