"use client";

import { useCallback, useEffect, useState } from "react";
import type { Database } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";

type Row = Database["public"]["Tables"]["odoo_sync"]["Row"];

const when = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Windhoek" }).format(
    new Date(iso),
  );

const KIND: Record<string, string> = { order: "Order", quote: "Teamwear quote", bag_quote: "Bag quote", creator_bill: "Creator bill" };

const PILL: Record<string, string> = {
  ok: "bg-[var(--ok-muted)] text-[var(--ok)]",
  needs_review: "bg-[rgba(232,163,23,0.16)] text-[var(--warn)]",
  error: "bg-[rgba(226,59,74,0.16)] text-[var(--danger)]",
};

export default function AdminOdooPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");

  const load = useCallback(async () => {
    const { data } = await createClient()
      .from("odoo_sync")
      .select("*")
      .neq("kind", "lock")
      .order("updated_at", { ascending: false })
      .limit(300);
    setRows(data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(orderId?: string) {
    setBusy(orderId ?? "all");
    setNote("");
    try {
      const res = await fetch("/api/admin/odoo-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(orderId ? { orderId } : {}),
      });
      const body = (await res.json()) as { error?: string; changed?: string[] };
      setNote(body.error ?? (body.changed?.length ? body.changed.join(" · ") : "Up to date. Nothing to change."));
    } catch {
      setNote("Could not reach the server.");
    } finally {
      setBusy(null);
      await load();
    }
  }

  const attention = rows.filter((r) => r.state !== "ok");
  const done = rows.filter((r) => r.state === "ok");

  const table = (list: Row[], empty: string) => (
    <div className="mt-3 overflow-x-auto rounded-xl border border-[var(--border)]">
      <table className="w-full min-w-[720px] text-sm">
        <thead className="bg-[var(--surface-2)] text-left text-xs uppercase tracking-wider text-[var(--muted)]">
          <tr>
            <th className="px-3 py-2">What</th>
            <th className="px-3 py-2">Status</th>
            <th className="px-3 py-2">Details</th>
            <th className="px-3 py-2">Updated</th>
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <tr>
              <td colSpan={5} className="px-3 py-6 text-center text-[var(--muted)]">
                Loading…
              </td>
            </tr>
          ) : list.length === 0 ? (
            <tr>
              <td colSpan={5} className="px-3 py-6 text-center text-[var(--muted)]">
                {empty}
              </td>
            </tr>
          ) : (
            list.map((r) => (
              <tr key={`${r.kind}:${r.site_id}`} className="border-t border-[var(--border)] align-top">
                <td className="px-3 py-2.5">
                  <div className="font-semibold">{r.site_id}</div>
                  <div className="text-xs text-[var(--muted)]">{KIND[r.kind] ?? r.kind}</div>
                </td>
                <td className="px-3 py-2.5">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${PILL[r.state] ?? ""}`}>
                    {r.state === "needs_review" ? "Needs a person" : r.state === "error" ? "Failed" : "In Odoo"}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-[var(--muted)]">{r.message ?? "—"}</td>
                <td className="px-3 py-2.5 whitespace-nowrap">{when(r.updated_at)}</td>
                <td className="px-3 py-2.5 text-right">
                  {r.kind === "order" && (
                    <button
                      type="button"
                      disabled={!!busy}
                      onClick={() => void run(r.site_id)}
                      className="rounded-lg border border-[var(--border)] px-3 py-1 text-xs font-semibold disabled:opacity-50"
                    >
                      {busy === r.site_id ? "…" : "Retry"}
                    </button>
                  )}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );

  return (
    <div>
      <div className="flex flex-wrap items-start gap-3">
        <div>
          <h1 className="font-[family-name:var(--font-oswald)] text-3xl uppercase">Odoo sync</h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--muted)]">
            Paid orders, payments, invoices, deliveries, quotes and creator bills go to Odoo by themselves within seconds, and are checked again every
            10 minutes. Anything the site can&apos;t finish alone shows here and is emailed to staff.
          </p>
        </div>
        <button
          type="button"
          disabled={!!busy}
          onClick={() => void run()}
          className="ml-auto rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[#0c110b] disabled:opacity-50"
        >
          {busy === "all" ? "Syncing…" : "Sync now"}
        </button>
      </div>
      {note && <p className="mt-3 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm">{note}</p>}

      <h2 className="mt-6 text-sm font-semibold uppercase tracking-wider text-[var(--muted)]">Needs attention ({attention.length})</h2>
      {table(attention, "Nothing stuck. Everything is in Odoo.")}

      <h2 className="mt-8 text-sm font-semibold uppercase tracking-wider text-[var(--muted)]">Recently synced</h2>
      {table(done.slice(0, 50), "Nothing synced yet.")}
    </div>
  );
}
