import { NextResponse } from "next/server";
import { createOdooClient, odooConfigFromEnv, OdooConfigError } from "@/lib/odoo";
import { OdooSyncBusyError, odooSyncEnabled, runOdooSync } from "@/lib/odoo-sync";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Admin "Retry" / "Run now" on /admin/odoo. Body: { orderId?: string } */
export async function POST(req: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (!isAdmin) return NextResponse.json({ error: "Not authorized." }, { status: 403 });
  if (!odooSyncEnabled()) return NextResponse.json({ error: "Odoo sync is switched off." }, { status: 409 });

  const body = (await req.json().catch(() => ({}))) as { orderId?: unknown };
  const orderId = typeof body.orderId === "string" && body.orderId.length < 64 ? body.orderId : undefined;

  let odoo;
  try {
    odoo = createOdooClient(odooConfigFromEnv(), { timeoutMs: 20_000, retries: 2 });
  } catch (error) {
    return NextResponse.json({ error: error instanceof OdooConfigError ? error.message : "Odoo is not configured." }, { status: 500 });
  }

  const admin = createAdminClient();
  // Forget the remembered state so the order is looked at again.
  if (orderId) await admin.from("odoo_sync").update({ synced: null }).eq("kind", "order").eq("site_id", orderId);

  try {
    const result = await runOdooSync(admin, odoo, {
      apply: true,
      orderIds: orderId ? [orderId] : undefined,
      since: orderId ? undefined : new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString(),
      timeBudgetMs: 45_000,
    });
    return NextResponse.json({
      ok: true,
      changed: result.changed,
      attention: result.attention.map((a) => ({ id: a.id, state: a.state, message: a.message })),
    });
  } catch (error) {
    if (error instanceof OdooSyncBusyError) return NextResponse.json({ error: "A sync is already running. Try again in a minute." }, { status: 409 });
    return NextResponse.json({ error: error instanceof Error ? error.message.slice(0, 300) : "Sync failed." }, { status: 500 });
  }
}
