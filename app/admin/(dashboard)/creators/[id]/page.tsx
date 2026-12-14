"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CREATOR_MAX_RATE, browserOrigin, creatorLink, isCreatorSlug, normalizeCreatorSlug } from "@/lib/creators";
import type { Database } from "@/lib/database.types";
import { formatChargeNad } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type Creator = Database["public"]["Tables"]["creators"]["Row"];
type Commission = Database["public"]["Views"]["creator_commission_details"]["Row"];
type Payout = Database["public"]["Tables"]["creator_payouts"]["Row"];
type Stats = Database["public"]["Functions"]["creator_stats"]["Returns"][number];
type PayoutRequest = Database["public"]["Tables"]["creator_payout_requests"]["Row"];
type Code = Pick<Database["public"]["Tables"]["discount_codes"]["Row"], "code" | "rate" | "creator_rate" | "active">;

const day = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Windhoek" }).format(new Date(iso))
    : "—";

const STATUS: Record<string, { label: string; className: string }> = {
  pending: { label: "Pending", className: "bg-[rgba(232,163,23,0.16)] text-[var(--warn)]" },
  approved: { label: "Owed", className: "bg-[var(--ok-muted)] text-[var(--ok)]" },
  paid: { label: "Paid", className: "bg-[var(--ok)] text-white" },
  void: { label: "Void", className: "bg-[rgba(226,59,74,0.16)] text-[var(--danger)]" },
};

export default function AdminCreatorPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [creator, setCreator] = useState<Creator | null | undefined>(undefined);
  const [form, setForm] = useState<Creator | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [rows, setRows] = useState<Commission[]>([]);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [requests, setRequests] = useState<PayoutRequest[]>([]);
  const [codes, setCodes] = useState<Code[]>([]);
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const sb = createClient();
    const [c, s, list, p, req, dc] = await Promise.all([
      sb.from("creators").select("*").eq("id", id).maybeSingle(),
      sb.rpc("creator_stats"),
      sb.from("creator_commission_details").select("*").eq("creator_id", id).order("created_at", { ascending: false }),
      sb.from("creator_payouts").select("*").eq("creator_id", id).order("created_at", { ascending: false }),
      sb.from("creator_payout_requests").select("*").eq("creator_id", id).order("created_at", { ascending: false }).limit(10),
      sb.from("discount_codes").select("code, rate, creator_rate, active").eq("creator_id", id).order("code"),
    ]);
    for (const r of [c, s, list, p, req, dc]) if (r.error) toast.error(r.error.message);
    setRequests(req.data ?? []);
    setCodes(dc.data ?? []);
    setCreator(c.data ?? null);
    setForm(c.data ?? null);
    setStats((s.data ?? []).find((row) => row.creator_id === id) ?? null);
    setRows(list.data ?? []);
    setPayouts(p.data ?? []);
  }, [id]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  if (creator === undefined) return <p className="text-[var(--muted)]">Loading…</p>;
  if (!creator || !form) {
    return (
      <div>
        <p className="text-sm">Creator not found.</p>
        <Link href="/admin/creators" className="mt-4 inline-block text-sm underline">
          Back to creators
        </Link>
      </div>
    );
  }

  const owed = Number(stats?.approved ?? 0);
  const openRequest = requests.find((r) => r.status === "open") ?? null;
  const link = creatorLink(browserOrigin(), creator.slug);

  async function save() {
    if (!form || !creator) return;
    const slug = normalizeCreatorSlug(form.slug);
    if (!isCreatorSlug(slug)) {
      toast.error("Link name: lowercase letters, numbers or hyphens, up to 30.");
      return;
    }
    const rate = Number(form.rate);
    if (!Number.isFinite(rate) || rate <= 0 || rate > CREATOR_MAX_RATE) {
      toast.error(`Commission must be more than 0 and at most ${CREATOR_MAX_RATE}%.`);
      return;
    }
    if (
      slug !== creator.slug &&
      !confirm(`Change the link to /r/${slug}? The old link /r/${creator.slug} keeps working for this creator.`)
    ) {
      return;
    }
    setBusy(true);
    const { error } = await createClient()
      .from("creators")
      .update({
        name: form.name.trim(),
        slug,
        email: form.email.trim(),
        rate: Math.round(rate * 100) / 100,
        active: form.active,
        payout_details: form.payout_details?.trim() || null,
        notes: form.notes?.trim() || null,
      })
      .eq("id", creator.id);
    setBusy(false);
    if (error) {
      toast.error(error.code === "23505" ? "That link name or email already belongs to a creator." : error.message);
      return;
    }
    toast.success("Saved");
    void load();
  }

  async function payout() {
    if (!creator || owed <= 0) return;
    if (!confirm(`Record a payout of ${formatChargeNad(owed)} to ${creator.name}? Do this after you have sent the money.`)) return;
    setBusy(true);
    const { error } = await createClient().rpc("creator_record_payout", {
      p_creator_id: creator.id,
      p_reference: reference,
    });
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Payout recorded");
    setReference("");
    void load();
  }

  async function decline() {
    if (!openRequest) return;
    const reason = prompt("Why decline this payout request? The creator sees this.", "");
    if (reason === null) return;
    setBusy(true);
    const { error } = await createClient().rpc("creator_decline_payout_request", {
      p_request_id: openRequest.id,
      p_reason: reason,
    });
    setBusy(false);
    if (error) toast.error(error.message);
    else {
      toast.success("Request declined");
      void load();
    }
  }

  async function setVoid(row: Commission, value: boolean) {
    if (!row.id) return;
    let reason = "";
    if (value) {
      const answer = prompt(`Why void the commission on order ${row.order_id}? (e.g. returned)`, "Returned");
      if (answer === null) return;
      reason = answer;
    }
    const { error } = await createClient().rpc("creator_set_commission_void", {
      p_commission_id: row.id,
      p_void: value,
      p_reason: reason,
    });
    if (error) toast.error(error.message);
    else {
      toast.success(value ? "Commission voided" : "Commission restored");
      void load();
    }
  }

  async function remove() {
    if (!creator) return;
    if (!confirm(`Delete ${creator.name}? Their link stops working. Creators with sales can only be switched off.`)) return;
    const { error } = await createClient().from("creators").delete().eq("id", creator.id);
    if (error) {
      toast.error(error.code === "23503" ? "This creator has sales or payouts. Switch them off instead." : error.message);
      return;
    }
    toast.success("Creator deleted");
    router.push("/admin/creators");
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy");
    }
  }

  return (
    <div>
      <Link href="/admin/creators" className="text-sm text-[var(--muted)] hover:underline">
        ← Creators
      </Link>
      <h1 className="mt-2 font-[family-name:var(--font-oswald)] text-3xl uppercase sm:text-4xl">{creator.name}</h1>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
        <button type="button" onClick={() => void copy()} className="text-[var(--accent)] hover:underline">
          {link}
        </button>
        {!creator.active ? <span className="rounded bg-[var(--hover)] px-1.5 py-0.5 text-xs text-[var(--muted)]">Switched off</span> : null}
      </div>

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
        {[
          ["Clicks", String(Number(stats?.clicks ?? 0))],
          ["Clicks, 30 days", String(Number(stats?.clicks_30d ?? 0))],
          ["Orders", String(Number(stats?.orders ?? 0))],
          ["Sales (ex VAT)", formatChargeNad(Number(stats?.sales ?? 0))],
          ["Pending", formatChargeNad(Number(stats?.pending ?? 0))],
          ["Paid so far", formatChargeNad(Number(stats?.paid ?? 0))],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
            <div className="text-xs uppercase tracking-wider text-[var(--muted)]">{label}</div>
            <div className="mt-1 break-words text-lg font-semibold tabular-nums">{value}</div>
          </div>
        ))}
      </div>

      <section className="mt-6 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <h2 className="text-sm font-bold uppercase tracking-wider">Owed now: {formatChargeNad(owed)}</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Send the money first (details below), then record it here. All owed commissions are marked paid, and an open
          payout request closes as paid.
        </p>
        {openRequest ? (
          <div className="mt-3 rounded-lg bg-[#fff8e8] p-3 text-sm">
            <p className="font-semibold text-[#8a5a00]">
              Asked to be paid {formatChargeNad(Number(openRequest.amount))} on {day(openRequest.created_at)}
            </p>
            <p className="mt-1 whitespace-pre-wrap">{openRequest.payout_details}</p>
            <button type="button" onClick={() => void decline()} disabled={busy} className="mt-2 text-xs text-[var(--danger)] underline">
              Decline request
            </button>
          </div>
        ) : null}
        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
          <Input
            value={reference}
            onChange={(e) => setReference(e.target.value)}
            placeholder="Reference the creator sees, e.g. EFT 2 Dec"
            className="sm:max-w-xs"
          />
          <Button type="button" onClick={() => void payout()} disabled={busy || owed <= 0}>
            Record payout of {formatChargeNad(owed)}
          </Button>
        </div>
      </section>

      <section className="mt-6 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <h2 className="text-sm font-bold uppercase tracking-wider">Discount codes</h2>
        {codes.length ? (
          <ul className="mt-2 flex flex-wrap gap-2 text-sm">
            {codes.map((dc) => (
              <li key={dc.code} className={cn("rounded-lg bg-[var(--hover)] px-3 py-1.5", !dc.active && "opacity-50")}>
                <b>{dc.code}</b> · {Number(dc.rate)}% off · earns {Number(dc.creator_rate ?? creator.rate)}%
                {!dc.active ? " · off" : ""}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-sm text-[var(--muted)]">None yet.</p>
        )}
        <Link href="/admin/discounts" className="mt-2 inline-block text-xs underline">
          Manage codes in Discounts
        </Link>
      </section>

      <section className="mt-6 overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        <h2 className="px-4 pt-4 text-sm font-bold uppercase tracking-wider">Sales</h2>
        {rows.length ? (
          <table className="mt-2 w-full min-w-[540px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-[var(--muted)]">
              <tr className="border-b border-[var(--border)]">
                <th className="px-4 py-2 font-medium">Date</th>
                <th className="px-4 py-2 font-medium">Order</th>
                <th className="px-4 py-2 text-right font-medium">Products</th>
                <th className="px-4 py-2 text-right font-medium">Commission</th>
                <th className="px-4 py-2 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const st = STATUS[r.status ?? ""] ?? STATUS.pending;
                return (
                  <tr key={r.id} className="border-b border-[var(--border)] last:border-0 align-top">
                    <td className="px-4 py-2 whitespace-nowrap">{day(r.created_at)}</td>
                    <td className="px-4 py-2">
                      <Link href={`/admin/orders/${r.order_id}`} className="underline">
                        {r.order_id}
                      </Link>
                      {r.is_layby ? <span className="ml-1 text-xs text-[var(--muted)]">layby</span> : null}
                      <span className="ml-1 rounded bg-[var(--hover)] px-1.5 py-0.5 text-xs">
                        {r.source === "code" ? `Code ${r.discount_code ?? ""}` : "Link"}
                      </span>
                      <div className="text-xs text-[var(--muted)]">{r.customer_name}</div>
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatChargeNad(Number(r.base_amount))}</td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {formatChargeNad(Number(r.amount))}
                      <div className="text-xs text-[var(--muted)]">{Number(r.rate)}%</div>
                    </td>
                    <td className="px-4 py-2">
                      <span className={cn("rounded px-1.5 py-0.5 text-xs font-medium", st.className)}>{st.label}</span>
                      <div className="mt-1 text-xs text-[var(--muted)]">
                        {r.status === "pending"
                          ? r.available_at
                            ? `Owed from ${day(r.available_at)}`
                            : "When layby is paid"
                          : r.status === "void"
                            ? r.void_reason || (r.order_status === "cancelled" ? "Order cancelled" : "")
                            : ""}
                      </div>
                      {r.status === "paid" ? null : r.voided_at ? (
                        <button type="button" onClick={() => void setVoid(r, false)} className="mt-1 text-xs underline">
                          Restore
                        </button>
                      ) : r.order_status !== "cancelled" ? (
                        <button type="button" onClick={() => void setVoid(r, true)} className="mt-1 text-xs text-[var(--danger)] underline">
                          Void
                        </button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="p-4 text-sm text-[var(--muted)]">No sales yet.</p>
        )}
      </section>

      {payouts.length ? (
        <section className="mt-6 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
          <h2 className="text-sm font-bold uppercase tracking-wider">Payouts</h2>
          <ul className="mt-2 divide-y divide-[var(--border)] text-sm">
            {payouts.map((p) => (
              <li key={p.id} className="flex flex-wrap justify-between gap-2 py-2">
                <span>
                  {day(p.created_at)}
                  {p.reference ? <span className="text-[var(--muted)]"> · {p.reference}</span> : null}
                  {p.paid_by ? <span className="text-[var(--muted)]"> · by {p.paid_by}</span> : null}
                </span>
                <span className="font-semibold tabular-nums">{formatChargeNad(Number(p.amount))}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-6 space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <h2 className="text-sm font-bold uppercase tracking-wider">Details</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="space-y-1.5">
            <Label>Name</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </label>
          <label className="space-y-1.5">
            <Label>Link name</Label>
            <Input
              value={form.slug}
              maxLength={30}
              onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "") })}
            />
          </label>
          <label className="space-y-1.5">
            <Label>Email (their sign-in)</Label>
            <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </label>
          <label className="space-y-1.5">
            <Label>Commission (%)</Label>
            <Input
              type="number"
              min="0.5"
              max={CREATOR_MAX_RATE}
              step="0.5"
              value={form.rate}
              onChange={(e) => setForm({ ...form, rate: Number(e.target.value) })}
            />
            <span className="block text-xs text-[var(--muted)]">Applies to new sales. Earlier sales keep their rate.</span>
          </label>
          <label className="space-y-1.5 md:col-span-2">
            <Label>Payout details (bank or mobile money; the creator can update these when they ask to be paid)</Label>
            <textarea
              value={form.payout_details ?? ""}
              onChange={(e) => setForm({ ...form, payout_details: e.target.value })}
              rows={2}
              className="w-full rounded-lg border border-[var(--border)] bg-transparent px-3 py-2 text-sm"
            />
          </label>
          <label className="space-y-1.5 md:col-span-2">
            <Label>Notes</Label>
            <textarea
              value={form.notes ?? ""}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              rows={2}
              className="w-full rounded-lg border border-[var(--border)] bg-transparent px-3 py-2 text-sm"
            />
          </label>
        </div>
        <label className="inline-flex items-center gap-2 text-sm">
          <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
          Active (switched off: the link still opens the site but no longer credits this creator)
        </label>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => void save()} disabled={busy}>
            Save
          </Button>
          <Button type="button" variant="ghost" onClick={() => void remove()}>
            Delete
          </Button>
        </div>
      </section>
    </div>
  );
}
