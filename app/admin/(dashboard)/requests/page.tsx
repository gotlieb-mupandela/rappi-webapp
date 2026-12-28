import Link from "next/link";
import { RequestAction } from "@/components/admin/request-actions";
import { eftBankDetails } from "@/lib/bank-details";
import { formatDate, formatPrice } from "@/lib/format";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Customer requests · Admin" };
export const dynamic = "force-dynamic";

const RETURN_STATUSES = ["requested", "approved", "rejected", "received", "refunded", "exchanged", "closed"];
const QUOTE_STATUSES = ["new", "quoted", "accepted", "declined", "closed"];

const h2 = "mt-10 font-[family-name:var(--font-oswald)] text-2xl uppercase";
const card = "rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4";
const empty = "mt-4 rounded-xl border border-[var(--border)] px-4 py-8 text-center text-sm text-[var(--muted)]";

type ReturnItem = { code: string; size: string; qty: number; exchange_size?: string };

export default async function AdminRequestsPage() {
  const supabase = await createClient();
  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (!isAdmin) return <p className="text-sm">Not authorized.</p>;

  const admin = createAdminClient();
  const [eft, proofs, returns, quotes] = await Promise.all([
    admin
      .from("payments")
      .select("id, company_ref, amount, customer_name, customer_email, created_at")
      .eq("provider", "eft")
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(100),
    admin
      .from("payment_proofs")
      .select("id, reference, amount, bank_reference, file_path, file_name, status, created_at, payment_id, order_id, layby_id, user_id")
      .order("created_at", { ascending: false })
      .limit(100),
    admin
      .from("return_requests")
      .select("id, order_id, kind, items, reason, status, staff_note, created_at")
      .order("created_at", { ascending: false })
      .limit(100),
    admin
      .from("teamwear_quotes")
      .select("id, created_at, name, email, organisation, sport, status")
      .not("status", "in", "(closed,declined)")
      .order("created_at", { ascending: false })
      .limit(100),
  ]);

  return (
    <div>
      <h1 className="font-[family-name:var(--font-oswald)] text-3xl uppercase sm:text-4xl">Customer requests</h1>
      <p className="mt-2 text-sm text-[var(--muted)]">
        EFT orders, proofs of payment, returns and teamwear quotes. Most come from customers&apos; AI assistants (MCP).
      </p>
      {!eftBankDetails() ? (
        <p className="mt-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm">
          EFT checkout is off: set EFT_ACCOUNT_NUMBER and EFT_BRANCH_CODE in the Vercel environment.
        </p>
      ) : null}

      <h2 className={h2}>EFT orders awaiting payment</h2>
      <p className="mt-1 text-sm text-[var(--muted)]">Check FNB for the reference, then Mark paid. That creates the order and emails the invoice.</p>
      {(eft.data ?? []).length === 0 ? (
        <p className={empty}>None waiting.</p>
      ) : (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {(eft.data ?? []).map((p) => (
            <article key={p.id} className={card}>
              <p className="font-mono font-semibold">{p.company_ref}</p>
              <p className="text-sm">
                {p.customer_name} · <span className="break-all">{p.customer_email}</span>
              </p>
              <p className="mt-1 text-sm">
                {formatPrice(Number(p.amount))} · {formatDate(p.created_at)}
              </p>
              <div className="mt-3 flex flex-wrap gap-3">
                <RequestAction action="eft_paid" id={p.id} label="Mark paid" confirmText={`Mark ${p.company_ref} as paid?`} />
                <RequestAction action="eft_cancel" id={p.id} label="Cancel (unpaid)" confirmText={`Cancel ${p.company_ref}?`} />
              </div>
            </article>
          ))}
        </div>
      )}

      <h2 className={h2}>Proofs of payment</h2>
      {(proofs.data ?? []).length === 0 ? (
        <p className={empty}>No proofs yet.</p>
      ) : (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {(proofs.data ?? []).map((p) => (
            <article key={p.id} className={card}>
              <p className="font-mono font-semibold">{p.reference}</p>
              <p className="text-sm">
                {p.amount ? formatPrice(Number(p.amount)) : "Amount not given"} · {formatDate(p.created_at)} · {p.status}
              </p>
              {p.bank_reference ? <p className="text-xs text-[var(--muted)]">Bank ref: {p.bank_reference}</p> : null}
              <div className="mt-2 flex flex-wrap gap-3 text-xs font-semibold text-[var(--accent)]">
                {p.file_path ? (
                  <a href={`/api/admin/requests?proof=${p.id}`} target="_blank" rel="noopener noreferrer">
                    Open {p.file_name || "file"}
                  </a>
                ) : null}
                {p.layby_id ? <Link href={`/admin/laybys/${p.layby_id}`}>Layby {p.layby_id} (record payment)</Link> : null}
                {p.order_id ? <Link href={`/admin/orders/${p.order_id}`}>Order {p.order_id}</Link> : null}
              </div>
              <div className="mt-3">
                <RequestAction action="proof" id={p.id} statuses={["submitted", "accepted", "rejected"]} current={p.status} withNote />
              </div>
            </article>
          ))}
        </div>
      )}

      <h2 className={h2}>Returns &amp; exchanges</h2>
      {(returns.data ?? []).length === 0 ? (
        <p className={empty}>No return requests.</p>
      ) : (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {(returns.data ?? []).map((r) => (
            <article key={r.id} className={card}>
              <p className="font-semibold">
                <span className="font-mono">{r.id}</span> · {r.kind} ·{" "}
                <Link href={`/admin/orders/${r.order_id}`} className="text-[var(--accent)]">
                  {r.order_id}
                </Link>
              </p>
              <p className="text-xs text-[var(--muted)]">
                {formatDate(r.created_at)} · {r.status}
              </p>
              <ul className="mt-2 text-sm">
                {((r.items as ReturnItem[] | null) ?? []).map((it, i) => (
                  <li key={i}>
                    {it.code} size {it.size} × {it.qty}
                    {it.exchange_size ? ` → size ${it.exchange_size}` : ""}
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-sm">{r.reason}</p>
              {r.staff_note ? <p className="mt-1 text-xs text-[var(--muted)]">Note: {r.staff_note}</p> : null}
              <div className="mt-3">
                <RequestAction action="return" id={r.id} statuses={RETURN_STATUSES} current={r.status} withNote label="Update & email" />
              </div>
            </article>
          ))}
        </div>
      )}

      <h2 className={h2}>Open teamwear quotes</h2>
      <p className="mt-1 text-sm text-[var(--muted)]">Set to &quot;quoted&quot; after you send the price, so the customer can accept it from their assistant.</p>
      {(quotes.data ?? []).length === 0 ? (
        <p className={empty}>No open quotes.</p>
      ) : (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {(quotes.data ?? []).map((q) => (
            <article key={q.id} className={card}>
              <p className="font-semibold">{q.organisation || q.name}</p>
              <p className="text-xs text-[var(--muted)]">
                {q.name} · {q.email} · {q.sport || "-"} · {formatDate(q.created_at)}
              </p>
              <div className="mt-3">
                <RequestAction action="quote" id={q.id} statuses={QUOTE_STATUSES} current={q.status} />
              </div>
            </article>
          ))}
        </div>
      )}
      <p className="mt-8 text-xs text-[var(--muted)]">
        Full quote details: <Link href="/admin/quotes">Quotes</Link>
      </p>
    </div>
  );
}
