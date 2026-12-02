import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { createOdooClient, odooConfigFromEnv, OdooConfigError } from "@/lib/odoo";
import { OdooSyncBusyError, runOdooSync, sendOdooAlerts } from "@/lib/odoo-sync";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Keeps Odoo in step with the website: new paid orders and customers, payments,
 * invoices, deliveries, cancellations, quotes (CRM) and monthly creator bills.
 *
 * Called every 10 minutes by Supabase pg_cron (ODOO_SYNC_SECRET), daily by
 * Vercel Cron (CRON_SECRET), and right after each payment (lib/odoo-sync-soon.ts).
 *
 * Off unless ODOO_ORDERS_SYNC=on. Safe to call repeatedly. Never deletes and
 * never sends email from Odoo.
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function matches(given: string, secret: string | undefined) {
  if (!secret) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(`Bearer ${secret}`).digest();
  return timingSafeEqual(a, b);
}

function authorized(req: Request) {
  const given = req.headers.get("authorization") ?? "";
  return matches(given, process.env.CRON_SECRET) || matches(given, process.env.ODOO_SYNC_SECRET);
}

async function run(req: Request) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "Not authorized." }, { status: 401 });
  }
  if (process.env.ODOO_ORDERS_SYNC !== "on") {
    return NextResponse.json({ ok: true, skipped: "ODOO_ORDERS_SYNC is not on" });
  }

  let odoo;
  try {
    odoo = createOdooClient(odooConfigFromEnv(), { timeoutMs: 20_000, retries: 2 });
  } catch (error) {
    const message = error instanceof OdooConfigError ? error.message : "Odoo is not configured.";
    return NextResponse.json({ error: message }, { status: 500 });
  }

  const supabase = createAdminClient();
  // A minute early covers clock skew with the database; worst case is one extra run.
  const started = new Date(Date.now() - 60_000).toISOString();
  try {
    const result = await runOdooSync(supabase, odoo, {
      apply: true,
      // Recent orders only: older ones are copied with `npm run odoo:orders`.
      since: new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString(),
      timeBudgetMs: 45_000,
    });
    // Tell the Supabase schedule everything up to `started` is handled, so it
    // stops calling until the website changes again (see 20261202200000_odoo_sync_wake.sql).
    if (!result.stoppedEarly) {
      const { error } = await supabase.from("odoo_sync_wake").update({ synced_at: started }).eq("id", true);
      if (error) console.error("odoo sync wake", error.message);
    }
    let alerted = 0;
    try {
      alerted = await sendOdooAlerts(supabase);
    } catch (error) {
      console.error("odoo alerts", error instanceof Error ? error.message : "unknown error");
    }
    // Order ids and counts only: no customer details in the response or logs.
    const summary = {
      ok: result.attention.every((a) => a.state !== "error"),
      created: result.orders.created.map((c) => c.order),
      changed: result.changed.length,
      leads: result.leads,
      bills: result.bills,
      attention: result.attention.map((a) => `${a.kind}:${a.id}`),
      alerted,
      stoppedEarly: result.stoppedEarly,
    };
    if (result.attention.length) console.warn("odoo sync", JSON.stringify(summary));
    return NextResponse.json(summary);
  } catch (error) {
    if (error instanceof OdooSyncBusyError) return NextResponse.json({ ok: true, skipped: "another sync is running" });
    console.error("odoo sync failed", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Sync failed." }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
