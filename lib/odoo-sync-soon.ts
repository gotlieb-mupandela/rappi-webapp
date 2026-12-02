import "server-only";

import { after } from "next/server";
import { createOdooClient, odooConfigFromEnv } from "@/lib/odoo";
import { odooSyncEnabled, runOdooSync } from "@/lib/odoo-sync";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Copies one order into Odoo right after the response is sent, so a paid order
 * reaches Odoo within seconds. Never blocks or breaks checkout: any failure is
 * recorded in odoo_sync and the 10-minute run picks it up again.
 */
export function syncOrderSoon(orderId: string | null | undefined) {
  if (!orderId || !odooSyncEnabled()) return;
  try {
    after(async () => {
      try {
        const odoo = createOdooClient(odooConfigFromEnv(), { timeoutMs: 15_000, retries: 1 });
        await runOdooSync(createAdminClient(), odoo, { apply: true, orderIds: [orderId], timeBudgetMs: 30_000, lockWaitMs: 25_000 });
      } catch (err) {
        console.error("odoo sync after payment", orderId, err instanceof Error ? err.message : "unknown error");
      }
    });
  } catch {
    // Called outside a request (script): the scheduled run covers it.
  }
}
