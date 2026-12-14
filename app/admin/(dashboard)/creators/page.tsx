"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  CREATOR_COOKIE_DAYS,
  CREATOR_DEFAULT_RATE,
  CREATOR_HOLD_DAYS,
  CREATOR_MAX_RATE,
  browserOrigin,
  creatorLink,
  isCreatorSlug,
  normalizeCreatorSlug,
} from "@/lib/creators";
import type { Database } from "@/lib/database.types";
import { formatChargeNad } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";

type Creator = Database["public"]["Tables"]["creators"]["Row"];
type Stats = Database["public"]["Functions"]["creator_stats"]["Returns"][number];
type PayoutRequest = Database["public"]["Tables"]["creator_payout_requests"]["Row"];

export default function AdminCreatorsPage() {
  const [creators, setCreators] = useState<Creator[]>([]);
  const [stats, setStats] = useState<Map<string, Stats>>(new Map());
  const [requests, setRequests] = useState<PayoutRequest[]>([]);
  const [codes, setCodes] = useState<Map<string, string[]>>(new Map());
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [email, setEmail] = useState("");
  const [rate, setRate] = useState(String(CREATOR_DEFAULT_RATE));
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const sb = createClient();
    const [{ data, error }, { data: s, error: statsError }, req, dc] = await Promise.all([
      sb.from("creators").select("*").order("name"),
      sb.rpc("creator_stats"),
      sb.from("creator_payout_requests").select("*").eq("status", "open").order("created_at"),
      sb.from("discount_codes").select("code, creator_id").not("creator_id", "is", null).order("code"),
    ]);
    if (error) toast.error(error.message);
    if (statsError) toast.error(statsError.message);
    setRequests(req.data ?? []);
    const byCreator = new Map<string, string[]>();
    for (const row of dc.data ?? []) {
      if (!row.creator_id) continue;
      byCreator.set(row.creator_id, [...(byCreator.get(row.creator_id) ?? []), row.code]);
    }
    setCodes(byCreator);
    setCreators(data ?? []);
    setStats(new Map((s ?? []).map((row) => [row.creator_id, row])));
    setLoading(false);
  }, []);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    const nextSlug = normalizeCreatorSlug(slug);
    const nextRate = Number(rate);
    if (!isCreatorSlug(nextSlug)) {
      toast.error("Link name: lowercase letters, numbers or hyphens, up to 30.");
      return;
    }
    if (!Number.isFinite(nextRate) || nextRate <= 0 || nextRate > CREATOR_MAX_RATE) {
      toast.error(`Commission must be more than 0 and at most ${CREATOR_MAX_RATE}%.`);
      return;
    }
    setBusy(true);
    const { error } = await createClient()
      .from("creators")
      .insert({ name: name.trim(), slug: nextSlug, email: email.trim(), rate: Math.round(nextRate * 100) / 100 });
    setBusy(false);
    if (error) {
      toast.error(
        error.code === "23505"
          ? "That link name or email already belongs to a creator."
          : error.message,
      );
      return;
    }
    toast.success("Creator added");
    setName("");
    setSlug("");
    setEmail("");
    setRate(String(CREATOR_DEFAULT_RATE));
    void load();
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Link copied");
    } catch {
      toast.error("Could not copy");
    }
  }

  if (loading) return <p className="text-[var(--muted)]">Loading…</p>;

  const totals = [...stats.values()].reduce(
    (t, s) => ({ approved: t.approved + Number(s.approved), pending: t.pending + Number(s.pending) }),
    { approved: 0, pending: 0 },
  );

  return (
    <div>
      <h1 className="font-[family-name:var(--font-oswald)] text-3xl uppercase sm:text-4xl">Creators</h1>
      <p className="mt-2 max-w-3xl text-sm text-[var(--muted)]">
        Each creator gets a link like <code>/r/name</code>, and you can give them discount codes in{" "}
        <Link href="/admin/discounts" className="underline">Discounts</Link> (a creator&rsquo;s code beats another creator&rsquo;s link). A shopper who taps it is remembered for{" "}
        {CREATOR_COOKIE_DAYS} days (the last link tapped wins), and the creator earns their commission on
        the products in any order they pay for, after discounts, without delivery or VAT. Commissions
        stay pending for {CREATOR_HOLD_DAYS} days (the returns window), and laybys until they are fully
        paid. Cancelled orders don&rsquo;t count, and creators don&rsquo;t earn on their own purchases.
        Customers can create their own link in My account → Creator (at {CREATOR_DEFAULT_RATE}%), or you
        can add someone below. Either way they see their link and earnings there when signed in with
        that email. Switch anyone off or change their rate on their page.
      </p>

      {requests.length ? (
        <section className="mt-6 rounded-xl border border-[#f0d9a6] bg-[#fff8e8] p-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-[#8a5a00]">
            Payout requests ({requests.length})
          </h2>
          <ul className="mt-2 divide-y divide-[#f0d9a6] text-sm">
            {requests.map((r) => {
              const c = creators.find((x) => x.id === r.creator_id);
              return (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span>
                    <Link href={`/admin/creators/${r.creator_id}`} className="font-semibold underline">
                      {c?.name ?? "Creator"}
                    </Link>
                    <span className="text-[var(--muted)]">
                      {" "}
                      · asked {new Date(r.created_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                    </span>
                  </span>
                  <span className="font-semibold tabular-nums">{formatChargeNad(Number(r.amount))}</span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <div className="mt-6 flex flex-wrap gap-3 text-sm">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
          <span className="text-[var(--muted)]">Owed now</span>
          <span className="ml-2 font-semibold tabular-nums">{formatChargeNad(totals.approved)}</span>
        </div>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
          <span className="text-[var(--muted)]">Pending</span>
          <span className="ml-2 font-semibold tabular-nums">{formatChargeNad(totals.pending)}</span>
        </div>
      </div>

      <div className="mt-6 overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)]">
        {creators.length ? (
          <table className="w-full min-w-[760px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-[var(--muted)]">
              <tr className="border-b border-[var(--border)]">
                <th className="px-4 py-3 font-medium">Creator</th>
                <th className="px-4 py-3 text-right font-medium">Owed</th>
                <th className="px-4 py-3 text-right font-medium">Pending</th>
                <th className="px-4 py-3 text-right font-medium">Paid</th>
                <th className="px-4 py-3 text-right font-medium">Orders</th>
                <th className="px-4 py-3 text-right font-medium">Clicks (30d)</th>
                <th className="px-4 py-3 text-right font-medium">Rate</th>
                <th className="px-4 py-3 font-medium">Link / codes</th>
              </tr>
            </thead>
            <tbody>
              {creators.map((c) => {
                const s = stats.get(c.id);
                const link = creatorLink(browserOrigin(), c.slug);
                return (
                  <tr key={c.id} className="border-b border-[var(--border)] last:border-0">
                    <td className="px-4 py-3">
                      <Link href={`/admin/creators/${c.id}`} className="font-semibold hover:underline">
                        {c.name}
                      </Link>
                      {!c.active ? (
                        <span className="ml-2 rounded bg-[var(--hover)] px-1.5 py-0.5 text-xs text-[var(--muted)]">Off</span>
                      ) : null}
                      <div className="text-xs text-[var(--muted)]">{c.email}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">{formatChargeNad(Number(s?.approved ?? 0))}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatChargeNad(Number(s?.pending ?? 0))}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatChargeNad(Number(s?.paid ?? 0))}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{Number(s?.orders ?? 0)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">
                      {Number(s?.clicks ?? 0)} <span className="text-[var(--muted)]">({Number(s?.clicks_30d ?? 0)})</span>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{Number(c.rate)}%</td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => void copy(link)}
                        className="text-left text-xs text-[var(--accent)] hover:underline"
                        title="Copy link"
                      >
                        /r/{c.slug}
                      </button>
                      {codes.get(c.id)?.length ? (
                        <div className="mt-0.5 text-xs font-semibold">{codes.get(c.id)!.join(", ")}</div>
                      ) : null}
                      {requests.some((r) => r.creator_id === c.id) ? (
                        <div className="mt-0.5 text-xs font-semibold text-[#8a5a00]">Asked to be paid</div>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="p-4 text-sm text-[var(--muted)]">No creators yet. Add the first one below.</p>
        )}
      </div>

      <form
        onSubmit={onCreate}
        className="mt-10 space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5"
      >
        <h2 className="text-sm font-bold uppercase tracking-wider">Add creator</h2>
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_140px]">
          <label className="space-y-1.5">
            <Label>Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Flo" required />
          </label>
          <label className="space-y-1.5">
            <Label>Link name</Label>
            <Input
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
              placeholder="flo"
              autoComplete="off"
              maxLength={30}
              required
            />
            <span className="block text-xs text-[var(--muted)]">
              {creatorLink(browserOrigin(), normalizeCreatorSlug(slug) || "name")}
            </span>
          </label>
          <label className="space-y-1.5">
            <Label>Email (their sign-in)</Label>
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="flo@example.com" required />
          </label>
          <label className="space-y-1.5">
            <Label>Commission (%)</Label>
            <Input
              type="number"
              min="0.5"
              max={CREATOR_MAX_RATE}
              step="0.5"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              required
            />
          </label>
        </div>
        <Button type="submit" disabled={busy}>
          {busy ? "Adding…" : "Add creator"}
        </Button>
      </form>
    </div>
  );
}
