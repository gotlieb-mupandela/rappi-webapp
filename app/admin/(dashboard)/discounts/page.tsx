"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CREATOR_DEFAULT_RATE, CREATOR_MAX_RATE } from "@/lib/creators";
import type { Database } from "@/lib/database.types";
import { isDiscountCodeShape, normalizeDiscountCode } from "@/lib/discount";
import { formatChargeNad } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type Creator = Pick<Database["public"]["Tables"]["creators"]["Row"], "id" | "name" | "email" | "slug" | "rate" | "active">;
type Stats = Database["public"]["Functions"]["discount_code_stats"]["Returns"][number];

type Row = {
  id: string;
  savedCode: string;
  code: string;
  rate: string;
  active: boolean;
  creatorId: string | null;
  creatorEmail: string;
  creatorRate: string;
};

type Use = {
  id: string;
  created_at: string;
  full_name: string;
  subtotal: number;
  discount_amount: number;
  status: string;
  commission: { amount: number; status: string; creator_id: string } | null;
};

const CARD =
  "rounded-[24px] bg-white shadow-[0_0_0_1px_rgba(14,20,14,0.04),0_1px_2px_rgba(14,20,14,0.04),0_12px_32px_-12px_rgba(14,20,14,0.1)]";

const COMMISSION_STATUS: Record<string, string> = {
  pending: "Pending",
  approved: "Owed",
  paid: "Paid",
  void: "Void",
};

const day = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Windhoek" }).format(new Date(iso));

function percent(value: string, max: number) {
  const n = Number(value);
  if (!value.trim() || !Number.isFinite(n) || n <= 0 || n > max) return null;
  return Math.round(n * 100) / 100;
}

/** A link name from an email: "Floyd.M+x@gmail.com" → "floyd-m". */
function slugFromEmail(email: string) {
  const base = email
    .split("@")[0]!
    .split("+")[0]!
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 26)
    .replace(/-+$/, "");
  return base || "creator";
}

function nameFromEmail(email: string) {
  const local = email.split("@")[0]!.split("+")[0]!.replace(/[._-]+/g, " ").trim();
  return local ? local.replace(/\b\w/g, (c) => c.toUpperCase()) : email;
}

export default function AdminDiscountsPage() {
  const [rows, setRows] = useState<Row[]>([]);
  const [creators, setCreators] = useState<Creator[]>([]);
  const [stats, setStats] = useState<Map<string, Stats>>(new Map());
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const [uses, setUses] = useState<Use[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [rate, setRate] = useState("10");
  const [creatorEmail, setCreatorEmail] = useState("");
  const [creatorRate, setCreatorRate] = useState(String(CREATOR_DEFAULT_RATE));

  const byId = useMemo(() => new Map(creators.map((c) => [c.id, c])), [creators]);
  const byEmail = useMemo(() => new Map(creators.map((c) => [c.email, c])), [creators]);

  const loadStats = useCallback(async () => {
    const { data, error } = await createClient().rpc("discount_code_stats");
    if (error || !data) return;
    setStats(new Map(data.map((s) => [s.code, s])));
  }, []);

  const load = useCallback(async () => {
    const sb = createClient();
    const [codes, people] = await Promise.all([
      sb.from("discount_codes").select("id, code, rate, active, creator_id, creator_rate").order("code"),
      sb.from("creators").select("id, name, email, slug, rate, active").order("name"),
    ]);
    if (codes.error) toast.error(codes.error.message);
    if (people.error) toast.error(people.error.message);
    const list = people.data ?? [];
    const emails = new Map(list.map((c) => [c.id, c.email]));
    setCreators(list);
    setRows(
      (codes.data ?? []).map((r) => ({
        id: r.id,
        savedCode: r.code,
        code: r.code,
        rate: String(Number(r.rate)),
        active: r.active,
        creatorId: r.creator_id,
        creatorEmail: r.creator_id ? (emails.get(r.creator_id) ?? "") : "",
        creatorRate: r.creator_rate == null ? "" : String(Number(r.creator_rate)),
      })),
    );
    setLoading(false);
    void loadStats();
  }, [loadStats]);

  useEffect(() => {
    void Promise.resolve().then(load);
    const timer = window.setInterval(() => void loadStats(), 15000);
    const onFocus = () => void loadStats();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [load, loadStats]);

  /**
   * The creator for an email: existing one, or a new creator after staff confirm.
   * null means not linked. undefined means stop (bad input or staff said no).
   */
  async function creatorFor(rawEmail: string): Promise<string | null | undefined> {
    const email = rawEmail.trim().toLowerCase();
    if (!email) return null;
    const found = byEmail.get(email);
    if (found) return found.id;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error("Enter the creator's email, or leave it empty.");
      return undefined;
    }
    const name = nameFromEmail(email);
    if (!confirm(`No creator uses ${email} yet. Add "${name}" as a new creator? They sign in with this email to see their dashboard.`)) {
      return undefined;
    }
    const base = slugFromEmail(email);
    const sb = createClient();
    for (let i = 1; i <= 9; i++) {
      const slug = i === 1 ? base : `${base}-${i}`;
      const { data, error } = await sb
        .from("creators")
        .insert({ name, slug, email, rate: CREATOR_DEFAULT_RATE })
        .select("id, name, email, slug, rate, active")
        .single();
      if (!error && data) {
        setCreators((list) => [...list, data]);
        toast.success(`Creator added: ${name} (/r/${slug})`);
        return data.id;
      }
      if (error?.code !== "23505") {
        toast.error(error?.message ?? "Could not add the creator.");
        return undefined;
      }
    }
    toast.error("Could not find a free link name. Add the creator in Admin › Creators first.");
    return undefined;
  }

  function check(input: { code: string; rate: string; creatorRate: string; creatorEmail: string }) {
    const nextCode = normalizeDiscountCode(input.code);
    if (!isDiscountCodeShape(nextCode)) {
      toast.error("Code: 2–32 letters, numbers, _ or -.");
      return null;
    }
    const nextRate = percent(input.rate, 100);
    if (nextRate == null) {
      toast.error("Discount must be more than 0 and at most 100%.");
      return null;
    }
    let nextCreatorRate: number | null = null;
    if (input.creatorEmail.trim() && input.creatorRate.trim()) {
      nextCreatorRate = percent(input.creatorRate, CREATOR_MAX_RATE);
      if (nextCreatorRate == null) {
        toast.error(`Creator earns: more than 0 and at most ${CREATOR_MAX_RATE}%.`);
        return null;
      }
    }
    return { code: nextCode, rate: nextRate, creatorRate: nextCreatorRate };
  }

  async function saveRow(row: Row) {
    const ok = check(row);
    if (!ok) return;
    setBusy(true);
    const creatorId = await creatorFor(row.creatorEmail);
    if (creatorId === undefined) {
      setBusy(false);
      return;
    }
    if (row.creatorId && creatorId !== row.creatorId) {
      const before = byId.get(row.creatorId);
      if (!confirm(`Move ${row.savedCode} away from ${before?.name ?? "its creator"}? Their past earnings stay with them; new orders go to the new choice.`)) {
        setBusy(false);
        return;
      }
    }
    const { error } = await createClient()
      .from("discount_codes")
      .update({
        code: ok.code,
        rate: ok.rate,
        active: row.active,
        creator_id: creatorId,
        creator_rate: creatorId ? ok.creatorRate : null,
      })
      .eq("id", row.id);
    setBusy(false);
    if (error) toast.error(error.code === "23505" ? "That code already exists." : error.message);
    else {
      toast.success("Code saved");
      void load();
    }
  }

  async function remove(row: Row) {
    if (!confirm(`Delete ${row.savedCode}? Shoppers can no longer use it. Past orders and earnings stay.`)) return;
    const { error } = await createClient().from("discount_codes").delete().eq("id", row.id);
    if (error) toast.error(error.message);
    else {
      toast.success("Deleted");
      void load();
    }
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    const ok = check({ code, rate, creatorRate, creatorEmail });
    if (!ok) return;
    setBusy(true);
    const creatorId = await creatorFor(creatorEmail);
    if (creatorId === undefined) {
      setBusy(false);
      return;
    }
    const { error } = await createClient().from("discount_codes").insert({
      code: ok.code,
      rate: ok.rate,
      active: true,
      creator_id: creatorId,
      creator_rate: creatorId ? ok.creatorRate : null,
    });
    setBusy(false);
    if (error) {
      toast.error(error.code === "23505" ? "That code already exists." : error.message);
      return;
    }
    toast.success("Discount code created");
    setCode("");
    setRate("10");
    setCreatorEmail("");
    setCreatorRate(String(CREATOR_DEFAULT_RATE));
    void load();
  }

  async function toggleUses(savedCode: string) {
    if (open === savedCode) {
      setOpen(null);
      return;
    }
    setOpen(savedCode);
    setUses(null);
    const sb = createClient();
    const { data: orders, error } = await sb
      .from("orders")
      .select("id, created_at, full_name, subtotal, discount_amount, status")
      .eq("discount_code", savedCode)
      .gt("discount_amount", 0)
      .order("created_at", { ascending: false })
      .limit(25);
    if (error) {
      toast.error(error.message);
      setUses([]);
      return;
    }
    const ids = (orders ?? []).map((o) => o.id);
    const { data: commissions } = ids.length
      ? await sb.from("creator_commission_details").select("order_id, amount, status, creator_id").in("order_id", ids)
      : { data: [] };
    const byOrder = new Map((commissions ?? []).map((c) => [c.order_id, c]));
    setUses(
      (orders ?? []).map((o) => {
        const c = byOrder.get(o.id);
        return {
          ...o,
          subtotal: Number(o.subtotal),
          discount_amount: Number(o.discount_amount),
          commission: c ? { amount: Number(c.amount), status: c.status ?? "pending", creator_id: c.creator_id ?? "" } : null,
        };
      }),
    );
  }

  if (loading) return <p className="text-[var(--muted)]">Loading…</p>;

  const linked = rows.filter((r) => r.creatorId);
  const totals = rows.reduce(
    (t, r) => {
      const s = stats.get(r.savedCode);
      t.uses30 += Number(s?.uses_30d ?? 0);
      if (r.creatorId) t.creatorSales += Number(s?.sales ?? 0);
      t.earned += Number(s?.commission ?? 0);
      t.owed += Number(s?.commission_owed ?? 0);
      t.pending += Number(s?.commission_pending ?? 0);
      return t;
    },
    { uses30: 0, creatorSales: 0, earned: 0, owed: 0, pending: 0 },
  );

  return (
    <div>
      <h1 className="font-[family-name:var(--font-oswald)] text-3xl uppercase sm:text-4xl">Discounts</h1>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--muted)]">
        Codes shoppers enter at checkout. The discount is a percent off products; shipping is not discounted. Link a code to
        a creator and they earn a share of every paid order that uses it (products after the discount, no shipping or VAT;
        default {CREATOR_DEFAULT_RATE}%). A creator&apos;s code beats another creator&apos;s link. Earnings follow the usual
        rules in <Link href="/admin/creators" className="underline">Creators</Link>: pending 14 days, then owed, then paid.
      </p>

      <div className="mt-6 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[
          ["Active codes", String(rows.filter((r) => r.active).length), `${linked.length} linked to creators`, false],
          ["Uses · last 30 days", String(totals.uses30), "Paid orders, not cancelled", false],
          ["Sales from creator codes", formatChargeNad(totals.creatorSales), "Products after discount", false],
          [
            "Creator earnings from codes",
            formatChargeNad(totals.earned),
            `${formatChargeNad(totals.owed)} owed · ${formatChargeNad(totals.pending)} pending`,
            true,
          ],
        ].map(([label, value, hint, green]) => (
          <div key={String(label)} className={cn(CARD, "px-5 py-4")}>
            <p className="text-[13px] text-[#727772]">{label}</p>
            <p className={cn("mt-1 text-2xl font-semibold tracking-[-0.03em] tabular-nums", green && "text-[#2f7a12]")}>{value}</p>
            <p className="mt-0.5 text-xs text-[#a4a9a3]">{hint}</p>
          </div>
        ))}
      </div>

      <datalist id="creator-emails">
        {creators.map((c) => (
          <option key={c.id} value={c.email}>
            {c.name} · /r/{c.slug}
          </option>
        ))}
      </datalist>

      <div className="mt-6 space-y-3">
        {rows.length ? (
          rows.map((row, i) => {
            const s = stats.get(row.savedCode);
            const creator = row.creatorId ? byId.get(row.creatorId) : undefined;
            const edit = (patch: Partial<Row>) => setRows((list) => list.map((r, j) => (j === i ? { ...r, ...patch } : r)));
            return (
              <div key={row.id} className={cn(CARD, "p-4 sm:p-5")}>
                <div className="grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_100px_minmax(0,1.4fr)_100px_auto]">
                  <label className="space-y-1">
                    <Label className="text-xs">Code</Label>
                    <Input value={row.code} onChange={(e) => edit({ code: e.target.value })} className="font-semibold uppercase" />
                  </label>
                  <label className="space-y-1">
                    <Label className="text-xs">Discount %</Label>
                    <Input type="number" min="0.01" max="100" step="0.01" value={row.rate} onChange={(e) => edit({ rate: e.target.value })} />
                  </label>
                  <label className="space-y-1">
                    <Label className="text-xs">Creator email</Label>
                    <Input
                      type="email"
                      list="creator-emails"
                      value={row.creatorEmail}
                      placeholder="Not linked"
                      onChange={(e) => edit({ creatorEmail: e.target.value })}
                    />
                  </label>
                  <label className="space-y-1">
                    <Label className="text-xs">Creator %</Label>
                    <Input
                      type="number"
                      min="0.5"
                      max={CREATOR_MAX_RATE}
                      step="0.5"
                      value={row.creatorRate}
                      placeholder={creator ? String(Number(creator.rate)) : "—"}
                      disabled={!row.creatorEmail.trim()}
                      onChange={(e) => edit({ creatorRate: e.target.value })}
                    />
                  </label>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-2 px-1 text-xs uppercase tracking-wider">
                      <input type="checkbox" checked={row.active} onChange={(e) => edit({ active: e.target.checked })} />
                      Active
                    </label>
                    <Button type="button" disabled={busy} onClick={() => void saveRow(row)}>
                      Save
                    </Button>
                    <Button type="button" variant="ghost" onClick={() => void remove(row)}>
                      Delete
                    </Button>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-black/[0.06] pt-3 text-sm">
                  <span>
                    <span className="text-[var(--muted)]">Uses</span>{" "}
                    <b className="tabular-nums">{Number(s?.uses ?? 0)}</b>
                    <span className="text-xs text-[var(--muted)]"> ({Number(s?.uses_30d ?? 0)} in 30 days)</span>
                  </span>
                  <span>
                    <span className="text-[var(--muted)]">Sales</span>{" "}
                    <b className="tabular-nums">{formatChargeNad(Number(s?.sales ?? 0))}</b>
                  </span>
                  {creator ? (
                    <>
                      <span>
                        <span className="text-[var(--muted)]">
                          <Link href={`/admin/creators/${creator.id}`} className="underline">
                            {creator.name}
                          </Link>{" "}
                          earned
                        </span>{" "}
                        <b className="tabular-nums text-[#2f7a12]">{formatChargeNad(Number(s?.commission ?? 0))}</b>
                        <span className="text-xs text-[var(--muted)]">
                          {" "}
                          ({formatChargeNad(Number(s?.commission_owed ?? 0))} owed · {formatChargeNad(Number(s?.commission_pending ?? 0))} pending)
                        </span>
                      </span>
                      {!creator.active ? (
                        <span className="rounded-full bg-[#fff1d6] px-2 py-0.5 text-xs font-semibold text-[#8a5a00]">
                          Creator switched off: no commission
                        </span>
                      ) : null}
                    </>
                  ) : (
                    <span className="text-[var(--muted)]">No creator</span>
                  )}
                  <button
                    type="button"
                    onClick={() => void toggleUses(row.savedCode)}
                    className="ml-auto text-sm font-semibold text-[#3a8c18] hover:underline"
                  >
                    {open === row.savedCode ? "Hide uses" : "View uses"}
                  </button>
                </div>

                {open === row.savedCode ? (
                  <div className="mt-3 overflow-x-auto">
                    {uses === null ? (
                      <p className="text-sm text-[var(--muted)]">Loading…</p>
                    ) : uses.length === 0 ? (
                      <p className="text-sm text-[var(--muted)]">No orders with this code yet.</p>
                    ) : (
                      <table className="w-full min-w-[560px] text-sm">
                        <thead className="text-left text-xs uppercase tracking-wider text-[var(--muted)]">
                          <tr>
                            <th className="py-2 pr-3 font-medium">Order</th>
                            <th className="py-2 pr-3 font-medium">Customer</th>
                            <th className="py-2 pr-3 text-right font-medium">Products</th>
                            <th className="py-2 pr-3 text-right font-medium">Discount</th>
                            <th className="py-2 text-right font-medium">Creator earns</th>
                          </tr>
                        </thead>
                        <tbody>
                          {uses.map((u) => {
                            const earner = u.commission ? byId.get(u.commission.creator_id) : undefined;
                            return (
                              <tr key={u.id} className="border-t border-black/[0.06]">
                                <td className="py-2 pr-3">
                                  <Link href={`/admin/orders/${u.id}`} className="font-mono font-semibold underline">
                                    {u.id}
                                  </Link>
                                  <div className="text-xs text-[var(--muted)]">
                                    {day(u.created_at)} · {u.status}
                                  </div>
                                </td>
                                <td className="py-2 pr-3">{u.full_name}</td>
                                <td className="py-2 pr-3 text-right tabular-nums">{formatChargeNad(u.subtotal - u.discount_amount)}</td>
                                <td className="py-2 pr-3 text-right tabular-nums text-[var(--muted)]">−{formatChargeNad(u.discount_amount)}</td>
                                <td className="py-2 text-right tabular-nums">
                                  {u.commission ? (
                                    <>
                                      <span className={cn("font-semibold", u.commission.status === "void" ? "text-[#a4a9a3] line-through" : "text-[#2f7a12]")}>
                                        {formatChargeNad(u.commission.amount)}
                                      </span>
                                      <div className="text-xs text-[var(--muted)]">
                                        {COMMISSION_STATUS[u.commission.status] ?? u.commission.status}
                                        {earner && earner.id !== row.creatorId ? ` · ${earner.name}` : ""}
                                      </div>
                                    </>
                                  ) : (
                                    <span className="text-[#a4a9a3]">—</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    )}
                  </div>
                ) : null}
              </div>
            );
          })
        ) : (
          <p className="text-sm text-[var(--muted)]">No discount codes yet.</p>
        )}
      </div>

      <form onSubmit={onCreate} className={cn(CARD, "mt-10 space-y-3 p-5")}>
        <h2 className="text-sm font-bold uppercase tracking-wider">Add code</h2>
        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_120px_minmax(0,1.4fr)_120px]">
          <label className="space-y-1.5">
            <Label>Code</Label>
            <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder="FLOYD10" autoComplete="off" required />
          </label>
          <label className="space-y-1.5">
            <Label>Discount (%)</Label>
            <Input type="number" min="0.01" max="100" step="0.01" value={rate} onChange={(e) => setRate(e.target.value)} required />
          </label>
          <label className="space-y-1.5">
            <Label>Creator email (optional)</Label>
            <Input
              type="email"
              list="creator-emails"
              value={creatorEmail}
              onChange={(e) => setCreatorEmail(e.target.value)}
              placeholder="floyd@example.com"
              autoComplete="off"
            />
          </label>
          <label className="space-y-1.5">
            <Label>Creator earns (%)</Label>
            <Input
              type="number"
              min="0.5"
              max={CREATOR_MAX_RATE}
              step="0.5"
              value={creatorRate}
              disabled={!creatorEmail.trim()}
              onChange={(e) => setCreatorRate(e.target.value)}
            />
          </label>
        </div>
        {creatorEmail.trim() ? (
          <p className="rounded-2xl bg-[#f6fbf2] px-4 py-3 text-sm text-[#1f5a0b]">
            Shoppers get {rate || "…"}% off with {normalizeDiscountCode(code) || "this code"}.{" "}
            {byEmail.get(creatorEmail.trim().toLowerCase())?.name ?? "The creator"} earns {creatorRate || CREATOR_DEFAULT_RATE}% of each
            paid order that uses it.
            {byEmail.has(creatorEmail.trim().toLowerCase()) ? "" : " New email: you'll be asked to add them as a creator."}
          </p>
        ) : null}
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Create code"}
        </Button>
      </form>
    </div>
  );
}
