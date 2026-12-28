import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";
import type { OdooClient } from "@/lib/odoo";
import { QUIET, odooDate, readAllSupabase, syncOrdersToOdoo, type OrderSyncResult } from "@/lib/odoo-orders";
import { escapeHtml } from "@/lib/html-escape";
import { staffSizeLabel } from "@/lib/shoe-sizes";

/**
 * Keeps Odoo in step with the website, after the sales order exists
 * (lib/odoo-orders.ts creates it):
 *
 *  - every website/app payment (card via DPO, layby EFT/cash) -> Odoo payment
 *  - fully paid order -> posted Odoo invoice, referenced by the website order id
 *    (the website invoice stays the customer's document; Odoo never emails)
 *  - payments matched to the invoice so it shows as paid
 *  - website status shipped/delivered -> Odoo delivery validated (stock goes down)
 *  - website order cancelled -> credit note / cancelled sales order, flagged for refund
 *  - teamwear and bag quotes -> CRM leads
 *  - creator commission -> one vendor bill per creator per month (min N$100)
 *
 * Rules: never deletes in Odoo, never sends email from Odoo, safe to run again
 * (every record is found again by its website id), and anything odd is left for
 * a person and recorded in public.odoo_sync instead of being guessed.
 */

type Supabase = SupabaseClient<Database>;
type OrderRow = Database["public"]["Tables"]["orders"]["Row"];
type SyncRow = Database["public"]["Tables"]["odoo_sync"]["Row"];
type M2O = [number, string] | false;

export type SyncState = "ok" | "needs_review" | "error";

export type FullSyncResult = {
  orders: OrderSyncResult;
  followed: number;
  changed: string[];
  attention: Array<{ kind: string; id: string; state: SyncState; message: string }>;
  leads: number;
  bills: number;
  stoppedEarly: boolean;
};

/** Journals by Odoo code. DPO is created by scripts/odoo-setup.ts. */
const JOURNAL_FOR_METHOD: Record<string, string> = { card: "DPO", eft: "BNK2", cash: "CSH1" };
const CREATOR_MIN = 100;
const CREATOR_PRODUCT_REF = "CREATOR-COMMISSION";
const FINGERPRINT_VERSION = "v1";

/**
 * Payments and invoices are added only for orders placed from this moment
 * (Windhoek midnight). Override with ODOO_ACCOUNTING_FROM=YYYY-MM-DD.
 */
function accountingFrom() {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(process.env.ODOO_ACCOUNTING_FROM ?? "") ? process.env.ODOO_ACCOUNTING_FROM : "2026-12-01";
  return new Date(`${day}T00:00:00+02:00`).toISOString();
}

const money = (n: number) => Math.round(n * 100) / 100;
const m2oId = (v: M2O) => (v ? v[0] : null);

function errorText(err: unknown) {
  return (err instanceof Error ? err.message : String(err)).slice(0, 500);
}

/** Returned by Odoo when a button opens a wizard instead of finishing. */
function isAction(value: unknown) {
  return !!value && typeof value === "object" && "type" in (value as Record<string, unknown>);
}

type RunOptions = {
  apply: boolean;
  orderIds?: string[];
  since?: string;
  timeBudgetMs?: number;
  /** Also copy quotes and creator bills (default true). */
  extras?: boolean;
  log?: (line: string) => void;
};

/** A run holds this lease; a crashed run frees it after LOCK_MS. */
const LOCK_MS = 90_000;

export class OdooSyncBusyError extends Error {
  constructor() {
    super("Another Odoo sync is running.");
    this.name = "OdooSyncBusyError";
  }
}

/**
 * Only one sync writes to Odoo at a time, so two near-simultaneous payment
 * confirmations can never create the same Odoo record twice. Dry runs skip it.
 */
async function withLock<T>(supabase: Supabase, waitMs: number, fn: () => Promise<T>): Promise<T> {
  const owner = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const { error: seedError } = await supabase
    .from("odoo_sync")
    .upsert({ kind: "lock", site_id: "global", updated_at: new Date(0).toISOString() }, { onConflict: "kind,site_id", ignoreDuplicates: true });
  if (seedError) throw new Error(`odoo sync lock: ${seedError.message}`);
  const until = Date.now() + waitMs;
  for (;;) {
    const { data, error } = await supabase
      .from("odoo_sync")
      .update({ updated_at: new Date().toISOString(), message: owner })
      .eq("kind", "lock")
      .eq("site_id", "global")
      .lt("updated_at", new Date(Date.now() - LOCK_MS).toISOString())
      .select("site_id");
    if (error) throw new Error(`odoo sync lock: ${error.message}`);
    if (data?.length) break;
    if (Date.now() > until) throw new OdooSyncBusyError();
    await new Promise((r) => setTimeout(r, 3_000));
  }
  try {
    return await fn();
  } finally {
    await supabase
      .from("odoo_sync")
      .update({ updated_at: new Date(0).toISOString() })
      .eq("kind", "lock")
      .eq("site_id", "global")
      .eq("message", owner);
  }
}

export async function runOdooSync(
  supabase: Supabase,
  odoo: OdooClient,
  opts: RunOptions & { lockWaitMs?: number },
): Promise<FullSyncResult> {
  if (!opts.apply) return runUnlocked(supabase, odoo, opts);
  return withLock(supabase, opts.lockWaitMs ?? 15_000, () => runUnlocked(supabase, odoo, opts));
}

async function runUnlocked(supabase: Supabase, odoo: OdooClient, opts: RunOptions): Promise<FullSyncResult> {
  const started = Date.now();
  const log = opts.log ?? (() => {});
  const outOfTime = () => !!opts.timeBudgetMs && Date.now() - started > opts.timeBudgetMs;

  // 1. New paid orders -> confirmed sales orders (and their customers).
  const orders = await syncOrdersToOdoo(supabase, odoo, {
    apply: opts.apply,
    orderIds: opts.orderIds,
    since: opts.since,
    limit: 25,
    customers: !opts.orderIds?.length,
    timeBudgetMs: opts.timeBudgetMs ? Math.max(5_000, opts.timeBudgetMs / 2) : undefined,
    log,
  });

  const result: FullSyncResult = {
    orders,
    followed: 0,
    changed: [],
    attention: [],
    leads: 0,
    bills: 0,
    stoppedEarly: orders.stoppedEarly,
  };

  const saved = new Map<string, SyncRow>();
  for (const r of await readAllSupabase<SyncRow>((from, to) => supabase.from("odoo_sync").select("*").range(from, to))) {
    saved.set(`${r.kind}:${r.site_id}`, r);
  }

  const record = async (
    kind: SyncRow["kind"],
    siteId: string,
    state: SyncState,
    fields: { message?: string | null; odoo_model?: string; odoo_id?: number | null; synced?: string | null; data?: unknown },
  ) => {
    const before = saved.get(`${kind}:${siteId}`);
    if (state !== "ok") result.attention.push({ kind, id: siteId, state, message: fields.message ?? "" });
    if (!opts.apply) return;
    const row = {
      kind,
      site_id: siteId,
      state,
      message: fields.message ?? null,
      odoo_model: fields.odoo_model ?? before?.odoo_model ?? null,
      odoo_id: fields.odoo_id ?? before?.odoo_id ?? null,
      synced: fields.synced === undefined ? (before?.synced ?? null) : fields.synced,
      data: (fields.data ?? before?.data ?? null) as SyncRow["data"],
      attempts: state === "ok" ? 0 : (before?.attempts ?? 0) + 1,
      // Alert again only when the problem changes; clear once fixed.
      alerted_at: state === "ok" || before?.message !== (fields.message ?? null) ? null : (before?.alerted_at ?? null),
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase.from("odoo_sync").upsert(row, { onConflict: "kind,site_id" });
    if (error) throw new Error(`odoo_sync write: ${error.message}`);
    saved.set(`${kind}:${siteId}`, row as SyncRow);
  };

  // Shared Odoo lookups.
  const journals = new Map<string, number>();
  for (const j of await odoo.searchRead<{ id: number; code: string }>("account.journal", [], ["code"])) {
    journals.set(j.code, j.id);
  }

  // 2. Follow every website order that is in Odoo.
  let siteOrders = await readAllSupabase<OrderRow>((from, to) => {
    let q = supabase.from("orders").select("*").order("created_at").range(from, to);
    if (opts.orderIds?.length) q = q.in("id", opts.orderIds);
    if (opts.since) q = q.gte("created_at", opts.since);
    return q;
  });
  const sos = new Map<string, SaleOrder>();
  for (let i = 0; i < siteOrders.length; i += 200) {
    const ids = siteOrders.slice(i, i + 200).map((o) => o.id);
    const rows = await odoo.searchRead<SaleOrder>("sale.order", [["client_order_ref", "in", ids]], SO_FIELDS, {
      context: { active_test: false },
    });
    for (const r of rows) if (r.client_order_ref) sos.set(r.client_order_ref, r);
  }
  siteOrders = siteOrders.filter((o) => sos.has(o.id));

  const laybys = new Map<string, Database["public"]["Tables"]["laybys"]["Row"]>();
  const laybyPayments = new Map<string, Database["public"]["Tables"]["layby_payments"]["Row"][]>();
  const cardPayments = new Map<string, Database["public"]["Tables"]["payments"]["Row"][]>();
  {
    const ids = siteOrders.map((o) => o.id);
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200);
      const [l, p] = await Promise.all([
        supabase.from("laybys").select("*").in("order_id", chunk),
        supabase.from("payments").select("*").in("order_id", chunk).eq("status", "paid"),
      ]);
      if (l.error) throw new Error(l.error.message);
      if (p.error) throw new Error(p.error.message);
      for (const r of l.data ?? []) laybys.set(r.order_id, r);
      for (const r of p.data ?? []) {
        if (!cardPayments.has(r.order_id!)) cardPayments.set(r.order_id!, []);
        cardPayments.get(r.order_id!)!.push(r);
      }
    }
    const laybyIds = [...laybys.values()].map((l) => l.id);
    for (let i = 0; i < laybyIds.length; i += 200) {
      const { data, error } = await supabase.from("layby_payments").select("*").in("layby_id", laybyIds.slice(i, i + 200));
      if (error) throw new Error(error.message);
      for (const r of data ?? []) {
        if (!laybyPayments.has(r.layby_id)) laybyPayments.set(r.layby_id, []);
        laybyPayments.get(r.layby_id)!.push(r);
      }
    }
  }

  for (const order of siteOrders) {
    if (outOfTime()) {
      result.stoppedEarly = true;
      break;
    }
    const so = sos.get(order.id)!;
    const layby = laybys.get(order.id) ?? null;
    const payments: SitePayment[] = layby
      ? (laybyPayments.get(layby.id) ?? []).map((p) => ({
          id: p.id,
          amount: Number(p.amount),
          method: p.method,
          at: p.created_at,
        }))
      : (cardPayments.get(order.id) ?? []).map((p) => ({
          id: p.id,
          amount: Number(p.amount),
          // Website EFT checkouts (marked paid by staff) land in the FNB journal, card in DPO.
          method: p.provider === "eft" ? "eft" : "card",
          at: p.paid_at ?? p.created_at,
        }));
    const paidSum = money(payments.reduce((s, p) => s + p.amount, 0));
    const fingerprint = [FINGERPRINT_VERSION, order.status, paidSum, layby?.status ?? "", so.state].join("|");
    const before = saved.get(`order:${order.id}`);
    if (before?.synced === fingerprint && before.state === "ok") continue;

    result.followed += 1;
    try {
      const outcome = await followOrder(odoo, { order, so, layby, payments, journals, apply: opts.apply });
      if (outcome.changes.length) {
        result.changed.push(`${order.id}: ${outcome.changes.join(", ")}`);
        log(`  ${order.id} (${so.name}): ${outcome.changes.join(", ")}`);
      }
      await record("order", order.id, outcome.state, {
        message: outcome.message ?? null,
        odoo_model: "sale.order",
        odoo_id: so.id,
        // Only remember the state once it is fully handled, so problems are retried.
        synced: outcome.state === "ok" ? fingerprint : null,
      });
    } catch (err) {
      await record("order", order.id, "error", { message: errorText(err), odoo_model: "sale.order", odoo_id: so.id, synced: null });
    }
  }

  // Orders the first step could not place in Odoo (missing product, VAT...).
  for (const r of orders.needsReview) {
    if (!sos.has(r.order)) await record("order", r.order, "needs_review", { message: r.reason, synced: null });
  }
  for (const e of orders.errors) {
    if (e.order && !sos.has(e.order)) await record("order", e.order, "error", { message: e.message.slice(0, 500), synced: null });
  }

  if ((opts.extras ?? true) && !opts.orderIds?.length && !outOfTime()) {
    result.leads = await syncQuotes(supabase, odoo, opts.apply, saved, record);
    if (!outOfTime()) result.bills = await syncCreatorBills(supabase, odoo, opts.apply, saved, record, log);
  }

  return result;
}

// ---------------------------------------------------------------------------
// Orders

const SO_FIELDS = ["name", "client_order_ref", "state", "partner_id", "amount_total", "picking_ids", "invoice_ids", "date_order"];

type SaleOrder = {
  id: number;
  name: string;
  client_order_ref: string | false;
  state: "draft" | "sent" | "sale" | "cancel";
  partner_id: M2O;
  amount_total: number;
  picking_ids: number[];
  invoice_ids: number[];
  date_order: string;
};

type SitePayment = { id: string; amount: number; method: string; at: string };

const INVOICE_FIELDS = [
  "name",
  "move_type",
  "state",
  "payment_state",
  "amount_total",
  "amount_residual",
  "reversed_entry_id",
  "journal_id",
  "matched_payment_ids",
];

type Invoice = {
  id: number;
  journal_id: M2O;
  matched_payment_ids: number[];
  name: string | false;
  move_type: string;
  state: "draft" | "posted" | "cancel";
  payment_state: string;
  amount_total: number;
  amount_residual: number;
  reversed_entry_id: M2O;
};

async function followOrder(
  odoo: OdooClient,
  ctx: {
    order: OrderRow;
    so: SaleOrder;
    layby: Database["public"]["Tables"]["laybys"]["Row"] | null;
    payments: SitePayment[];
    journals: Map<string, number>;
    apply: boolean;
  },
): Promise<{ state: SyncState; message?: string; changes: string[] }> {
  const { order, so, layby, payments, journals, apply } = ctx;
  const changes: string[] = [];
  const partnerId = m2oId(so.partner_id);
  if (!partnerId) return { state: "needs_review", message: `${so.name} has no customer`, changes };

  const cancelled = order.status === "cancelled" || layby?.status === "cancelled";
  const fullyPaid = !cancelled && (layby ? layby.status === "paid" : payments.length > 0);

  if (so.state === "draft" || so.state === "sent") {
    // Left as a quotation by the first step because totals differed.
    return { state: "needs_review", message: `${so.name} is still a quotation: Odoo total does not match the website`, changes };
  }

  // Orders from before the sync started: no automatic money entries, so VAT
  // returns already filed for past months never change. The accountant
  // invoices these by hand.
  if (new Date(order.created_at).getTime() < new Date(accountingFrom()).getTime()) {
    return {
      state: "ok",
      message: `Placed before ${accountingFrom().slice(0, 10)}: invoice and payment not added automatically`,
      changes,
    };
  }

  // -- Payments -------------------------------------------------------------
  const paymentIds: number[] = [];
  for (const p of payments) {
    const memo = `Website payment ${p.id}`;
    const found = await odoo.searchRead<{ id: number; state: string }>("account.payment", [["memo", "=", memo]], ["state"], {
      limit: 1,
    });
    if (found[0]) {
      paymentIds.push(found[0].id);
      continue;
    }
    const code = JOURNAL_FOR_METHOD[p.method];
    const journalId = code ? journals.get(code) : undefined;
    if (!journalId && !apply) {
      changes.push(`would record ${p.method} payment N$${p.amount} (journal ${code ?? p.method} not set up yet)`);
      continue;
    }
    if (!journalId) {
      return { state: "error", message: `No Odoo journal "${code ?? p.method}" for ${p.method} payments (run the Odoo setup)`, changes };
    }
    if (!apply) {
      changes.push(`would record ${p.method} payment N$${p.amount}`);
      continue;
    }
    const [id] = await odoo.create(
      "account.payment",
      [
        {
          payment_type: "inbound",
          partner_type: "customer",
          partner_id: partnerId,
          amount: p.amount,
          date: odooDate(p.at).slice(0, 10),
          journal_id: journalId,
          memo,
        },
      ],
      QUIET,
    );
    await odoo.call("account.payment", "action_post", { ids: [id], context: QUIET });
    paymentIds.push(id);
    changes.push(`payment N$${p.amount} (${p.method})`);
  }

  // -- Invoice ---------------------------------------------------------------
  let invoices = so.invoice_ids.length
    ? await odoo.read<Invoice>("account.move", so.invoice_ids, INVOICE_FIELDS)
    : [];
  const live = (t: string) => invoices.filter((m) => m.move_type === t && m.state !== "cancel");
  let invoice = live("out_invoice")[0] ?? null;

  if (fullyPaid && !invoice) {
    if (!apply) {
      changes.push("would create invoice");
    } else {
      const [wizard] = await odoo.create(
        "sale.advance.payment.inv",
        [{ advance_payment_method: "delivered" }],
        { ...QUIET, active_model: "sale.order", active_ids: [so.id], active_id: so.id },
      );
      await odoo.call("sale.advance.payment.inv", "create_invoices", {
        ids: [wizard],
        context: { ...QUIET, active_model: "sale.order", active_ids: [so.id], active_id: so.id },
      });
      const [fresh] = await odoo.read<SaleOrder>("sale.order", [so.id], ["invoice_ids"]);
      invoices = await odoo.read<Invoice>("account.move", fresh.invoice_ids, INVOICE_FIELDS);
      invoice = live("out_invoice")[0] ?? null;
      if (!invoice) return { state: "error", message: `Odoo made no invoice for ${so.name}`, changes };
      changes.push("invoice created");
    }
  }

  if (invoice && invoice.state === "draft" && fullyPaid && apply) {
    if (Math.abs(invoice.amount_total - Number(order.total)) > 0.05) {
      return {
        state: "needs_review",
        message: `Invoice for ${so.name} left as draft: Odoo N$${invoice.amount_total} vs website N$${order.total}`,
        changes,
      };
    }
    const day = odooDate(order.created_at).slice(0, 10);
    await odoo.write(
      "account.move",
      [invoice.id],
      // The website invoice number is the order id; keep it on the Odoo copy.
      { ref: order.id, payment_reference: order.id, invoice_date: day },
      QUIET,
    );
    await odoo.call("account.move", "action_post", { ids: [invoice.id], context: QUIET });
    [invoice] = await odoo.read<Invoice>("account.move", [invoice.id], INVOICE_FIELDS);
    changes.push(`invoice ${invoice.name} posted`);
  }

  // -- Match payments to the invoice ------------------------------------------
  // Payments with an accounting entry (card: DPO journal) are reconciled, so the
  // invoice shows Paid. Payments without one (EFT, cash: Odoo 20 posts those
  // when the bank statement arrives) are linked, so the invoice shows In Payment.
  const settled = (st: string) => st === "paid" || st === "in_payment" || st === "reversed";
  if (invoice && invoice.state === "posted" && !settled(invoice.payment_state) && paymentIds.length && apply) {
    const pays = await odoo.read<{ id: number; move_id: M2O; is_reconciled: boolean }>("account.payment", paymentIds, [
      "move_id",
      "is_reconciled",
    ]);
    const moveIds = pays.filter((p) => !p.is_reconciled && p.move_id).map((p) => m2oId(p.move_id)!);
    let matched = 0;
    if (moveIds.length) {
      const lines = await odoo.searchRead<{ id: number }>(
        "account.move.line",
        [
          ["move_id", "in", moveIds],
          ["account_type", "=", "asset_receivable"],
          ["reconciled", "=", false],
        ],
        ["id"],
      );
      for (const line of lines) {
        await odoo.call("account.move", "js_assign_outstanding_line", { ids: [invoice.id], line_id: line.id, context: QUIET });
        matched += 1;
      }
    }
    const unlinked = pays.filter((p) => !p.move_id && !invoice!.matched_payment_ids.includes(p.id)).map((p) => p.id);
    if (unlinked.length) {
      await odoo.write("account.move", [invoice.id], { matched_payment_ids: unlinked.map((id) => [4, id]) }, QUIET);
      matched += unlinked.length;
    }
    if (matched) changes.push("payment matched to invoice");
  }

  // -- Delivery ----------------------------------------------------------------
  if (!cancelled && (order.status === "shipped" || order.status === "delivered") && so.picking_ids.length) {
    const picks = await odoo.read<{ id: number; name: string; state: string; picking_type_code: string; move_ids: number[] }>(
      "stock.picking",
      so.picking_ids,
      ["name", "state", "picking_type_code", "move_ids"],
    );
    for (const pick of picks.filter((p) => p.picking_type_code === "outgoing" && p.state !== "done" && p.state !== "cancel")) {
      if (!apply) {
        changes.push(`would validate delivery ${pick.name}`);
        continue;
      }
      const moves = await odoo.read<{ id: number; product_uom_qty: number }>("stock.move", pick.move_ids, ["product_uom_qty"]);
      for (const m of moves) await odoo.write("stock.move", [m.id], { quantity: m.product_uom_qty, picked: true }, QUIET);
      const res = await odoo.call("stock.picking", "button_validate", {
        ids: [pick.id],
        context: { ...QUIET, skip_backorder: true, cancel_backorder: true, skip_sms: true, skip_immediate: true },
      });
      if (isAction(res)) {
        return { state: "needs_review", message: `Delivery ${pick.name} needs a person to validate it in Odoo`, changes };
      }
      changes.push(`delivery ${pick.name} done`);
    }
  }

  // -- Cancelled on the website ------------------------------------------------
  if (cancelled) {
    if (invoice && invoice.state === "posted") {
      const refund = live("out_refund").find((r) => m2oId(r.reversed_entry_id) === invoice!.id);
      if (!refund) {
        if (!apply) {
          changes.push("would create credit note");
        } else {
          const [wiz] = await odoo.create(
            "account.move.reversal",
            [{ move_ids: [[6, 0, [invoice.id]]], reason: `Website order ${order.id} cancelled`, journal_id: m2oId(invoice.journal_id) }],
            { ...QUIET, active_model: "account.move", active_ids: [invoice.id] },
          );
          await odoo.call("account.move.reversal", "refund_moves", {
            ids: [wiz],
            context: { ...QUIET, active_model: "account.move", active_ids: [invoice.id] },
          });
          const drafts = await odoo.searchRead<{ id: number }>(
            "account.move",
            [
              ["reversed_entry_id", "=", invoice.id],
              ["state", "=", "draft"],
            ],
            ["id"],
          );
          if (drafts.length) await odoo.call("account.move", "action_post", { ids: drafts.map((d) => d.id), context: QUIET });
          changes.push("credit note posted");
        }
      }
      // Open pickings are no longer needed.
      await cancelOpenPickings(odoo, so, apply, changes);
      if (payments.length) {
        return {
          state: "needs_review",
          message: `Cancelled after payment: refund the customer in DPO, then register the refund on the credit note in Odoo`,
          changes,
        };
      }
      return { state: "ok", changes };
    }
    if (so.state !== "cancel") {
      if (!apply) {
        changes.push("would cancel sales order");
      } else {
        await cancelOpenPickings(odoo, so, apply, changes);
        await odoo.call("sale.order", "action_cancel", { ids: [so.id], context: { ...QUIET, disable_cancel_warning: true } });
        changes.push("sales order cancelled");
      }
    }
    if (payments.length) {
      const fee = layby?.cancel_fee ? ` (cancellation fee N$${layby.cancel_fee})` : "";
      return {
        state: "needs_review",
        message: `Cancelled with N$${money(payments.reduce((s, p) => s + p.amount, 0))} paid${fee}: record the refund in Odoo when it is paid out`,
        changes,
      };
    }
  }

  return { state: "ok", changes };
}

async function cancelOpenPickings(odoo: OdooClient, so: SaleOrder, apply: boolean, changes: string[]) {
  if (!so.picking_ids.length) return;
  const picks = await odoo.read<{ id: number; name: string; state: string }>("stock.picking", so.picking_ids, ["name", "state"]);
  const open = picks.filter((p) => p.state !== "done" && p.state !== "cancel");
  if (!open.length) return;
  if (!apply) {
    changes.push(`would cancel ${open.map((p) => p.name).join(", ")}`);
    return;
  }
  await odoo.call("stock.picking", "action_cancel", { ids: open.map((p) => p.id), context: QUIET });
  changes.push(`cancelled ${open.map((p) => p.name).join(", ")}`);
}

// ---------------------------------------------------------------------------
// Quotes -> CRM

type Recorder = (
  kind: SyncRow["kind"],
  siteId: string,
  state: SyncState,
  fields: { message?: string | null; odoo_model?: string; odoo_id?: number | null; synced?: string | null; data?: unknown },
) => Promise<void>;

/** Every quote since the shop opened online (the list is small). */
const QUOTES_SINCE = "2026-09-01T00:00:00+02:00";

async function syncQuotes(supabase: Supabase, odoo: OdooClient, apply: boolean, saved: Map<string, SyncRow>, record: Recorder) {
  const since = new Date(QUOTES_SINCE).toISOString();
  let made = 0;

  const [{ data: teamwear, error: e1 }, { data: bags, error: e2 }] = await Promise.all([
    supabase.from("teamwear_quotes").select("*").gte("created_at", since).order("created_at"),
    supabase.from("bag_quotations").select("*").gte("created_at", since).not("email", "is", null).order("created_at"),
  ]);
  if (e1) throw new Error(e1.message);
  if (e2) throw new Error(e2.message);

  const create = async (kind: "quote" | "bag_quote", siteId: string, vals: Record<string, unknown>) => {
    if (saved.has(`${kind}:${siteId}`)) return;
    if (!apply) {
      made += 1;
      return;
    }
    try {
      const [id] = await odoo.create("crm.lead", [{ type: "lead", ...vals }], QUIET);
      await record(kind, siteId, "ok", { odoo_model: "crm.lead", odoo_id: id, synced: "lead" });
      made += 1;
    } catch (err) {
      await record(kind, siteId, "error", { message: errorText(err), odoo_model: "crm.lead" });
    }
  };

  for (const q of teamwear ?? []) {
    const rows: Array<[string, string]> = [
      ["Organisation", q.organisation],
      ["Sport", q.sport],
      ["Players", q.players],
      ["Sizes", q.sizes],
      ["Notes", q.notes],
    ];
    await create("quote", q.id, {
      name: `Teamwear quote: ${q.organisation || q.name}${q.sport ? ` (${q.sport})` : ""}`,
      contact_name: q.name,
      partner_name: q.organisation || false,
      email_from: q.email,
      description: rows
        .filter(([, v]) => v)
        .map(([k, v]) => `<p><b>${k}:</b> ${escapeHtml(v)}</p>`)
        .join(""),
    });
  }

  for (const b of bags ?? []) {
    const items = Array.isArray(b.items) ? (b.items as Array<Record<string, unknown>>) : [];
    const list = items
      .map((i) => {
        const bits = [i.qty ? `${i.qty} x` : "", i.name ?? i.code ?? "", i.size ? `size ${staffSizeLabel(String(i.size))}` : ""].filter(Boolean);
        return `<li>${escapeHtml(bits.join(" "))}</li>`;
      })
      .join("");
    await create("bag_quote", b.id, {
      name: `Bag quotation: ${b.item_count} item${b.item_count === 1 ? "" : "s"}`,
      email_from: b.email,
      expected_revenue: Number(b.subtotal) || 0,
      description: `<p>Quotation made on the website.</p>${list ? `<ul>${list}</ul>` : ""}`,
    });
  }
  return made;
}

// ---------------------------------------------------------------------------
// Creator commission -> monthly vendor bills

async function syncCreatorBills(
  supabase: Supabase,
  odoo: OdooClient,
  apply: boolean,
  saved: Map<string, SyncRow>,
  record: Recorder,
  log: (line: string) => void,
) {
  // Bill last month's commission (Windhoek time) once that month is over.
  const now = new Date(Date.now() + 2 * 3600_000);
  const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const label = lastMonth.toISOString().slice(0, 7);
  const billDate = new Date(monthStart.getTime() - 86_400_000).toISOString().slice(0, 10);

  const billed = new Set<string>();
  for (const r of saved.values()) {
    if (r.kind === "creator_bill" && Array.isArray(r.data)) for (const id of r.data as string[]) billed.add(id);
  }

  const commissions = await readAllSupabase<Database["public"]["Tables"]["creator_commissions"]["Row"]>((from, to) =>
    supabase
      .from("creator_commissions")
      .select("*")
      .is("voided_at", null)
      .is("payout_id", null)
      .lt("created_at", new Date(monthStart.getTime() - 2 * 3600_000).toISOString())
      .range(from, to),
  );
  const byCreator = new Map<string, typeof commissions>();
  for (const c of commissions) {
    if (billed.has(c.id)) continue;
    if (!byCreator.has(c.creator_id)) byCreator.set(c.creator_id, []);
    byCreator.get(c.creator_id)!.push(c);
  }
  if (!byCreator.size) return 0;

  const { data: creators, error } = await supabase.from("creators").select("id, name, email, slug").in("id", [...byCreator.keys()]);
  if (error) throw new Error(error.message);

  let productId: number | null = null;
  let made = 0;
  for (const creator of creators ?? []) {
    const key = `${creator.id}:${label}`;
    if (saved.has(`creator_bill:${key}`)) continue;
    const list = byCreator.get(creator.id)!;
    const total = money(list.reduce((s, c) => s + Number(c.amount), 0));
    // Under the minimum: nothing now, it rolls into next month.
    if (total < CREATOR_MIN) continue;
    if (!apply) {
      log(`  would bill creator ${creator.slug} N$${total} for ${label}`);
      made += 1;
      continue;
    }
    try {
      productId ??= await commissionProduct(odoo);
      const found = await odoo.searchRead<{ id: number }>(
        "res.partner",
        [
          ["email", "=ilike", creator.email.trim()],
          ["parent_id", "=", false],
        ],
        ["id"],
        { limit: 1, order: "id", context: { active_test: false } },
      );
      const partnerId =
        found[0]?.id ??
        (
          await odoo.create(
            "res.partner",
            [{ name: creator.name || creator.email, email: creator.email.trim(), supplier_rank: 1, comment: "Website creator" }],
            QUIET,
          )
        )[0];
      const [billId] = await odoo.create(
        "account.move",
        [
          {
            move_type: "in_invoice",
            partner_id: partnerId,
            ref: `Creator ${creator.slug} ${label}`,
            invoice_date: billDate,
            invoice_line_ids: [
              [
                0,
                0,
                {
                  product_id: productId,
                  name: `Creator commission ${label}: ${list.length} sale${list.length === 1 ? "" : "s"} via /r/${creator.slug}`,
                  quantity: 1,
                  price_unit: total,
                  tax_ids: [[6, 0, []]],
                },
              ],
            ],
          },
        ],
        QUIET,
      );
      await odoo.call("account.move", "action_post", { ids: [billId], context: QUIET });
      await record("creator_bill", key, "ok", {
        odoo_model: "account.move",
        odoo_id: billId,
        synced: String(total),
        data: list.map((c) => c.id),
      });
      log(`  creator ${creator.slug}: bill N$${total} for ${label}`);
      made += 1;
    } catch (err) {
      await record("creator_bill", key, "error", { message: errorText(err), odoo_model: "account.move" });
    }
  }
  return made;
}

async function commissionProduct(odoo: OdooClient) {
  const found = await odoo.searchRead<{ id: number }>("product.product", [["default_code", "=", CREATOR_PRODUCT_REF]], ["id"], {
    context: { active_test: false },
  });
  if (found[0]) return found[0].id;
  const [tmpl] = await odoo.create(
    "product.template",
    [
      {
        name: "Creator commission",
        type: "service",
        default_code: CREATOR_PRODUCT_REF,
        sale_ok: false,
        purchase_ok: true,
        list_price: 0,
        supplier_taxes_id: [[6, 0, []]],
      },
    ],
    QUIET,
  );
  const [variant] = await odoo.searchRead<{ id: number }>("product.product", [["product_tmpl_id", "=", tmpl]], ["id"]);
  return variant.id;
}

// ---------------------------------------------------------------------------
// Alerts: one email per new problem to the staff order-alert address.

export async function sendOdooAlerts(supabase: Supabase) {
  const { data, error } = await supabase
    .from("odoo_sync")
    .select("kind, site_id, state, message, attempts")
    .neq("state", "ok")
    .is("alerted_at", null)
    .order("updated_at");
  if (error) throw new Error(error.message);
  // Short network blips fix themselves on the next run: wait for a second failure.
  const rows = (data ?? []).filter((r) => r.state === "needs_review" || r.attempts >= 2);
  if (!rows.length) return 0;

  const { staffRecipients } = await import("@/lib/order-notify");
  const { sendEmail } = await import("@/lib/resend-pdf");
  const { metaSiteUrl } = await import("@/lib/meta/site");
  const to = staffRecipients();
  if (!to.length) return 0;

  const page = `${metaSiteUrl()}/admin/odoo`;
  const label = (r: (typeof rows)[number]) =>
    r.kind === "order" ? `Order ${r.site_id}` : r.kind === "creator_bill" ? `Creator bill ${r.site_id}` : `Quote ${r.site_id}`;
  const items = rows.map((r) => `<li><b>${escapeHtml(label(r))}</b>: ${escapeHtml(r.message ?? r.state)}</li>`).join("");
  await sendEmail({
    to,
    subject: `Odoo sync: ${rows.length} item${rows.length === 1 ? "" : "s"} need attention`,
    html: `<p>The website could not finish these in Odoo by itself:</p><ul>${items}</ul><p><a href="${page}">Open the Odoo sync page</a> to see them and retry.</p>`,
    text: `The website could not finish these in Odoo by itself:\n${rows.map((r) => `- ${label(r)}: ${r.message ?? r.state}`).join("\n")}\n\n${page}`,
  });
  const now = new Date().toISOString();
  for (const r of rows) {
    await supabase.from("odoo_sync").update({ alerted_at: now }).eq("kind", r.kind).eq("site_id", r.site_id);
  }
  return rows.length;
}

/** True when the live switch is on (ODOO_ORDERS_SYNC=on) and Odoo is configured. */
export function odooSyncEnabled() {
  return process.env.ODOO_ORDERS_SYNC === "on" && !!process.env.ODOO_URL && !!process.env.ODOO_API_KEY;
}
