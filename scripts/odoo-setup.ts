/**
 * One-time Odoo setup for the website sync.
 *
 *   npm run odoo:setup             dry run: shows what is missing
 *   npm run odoo:setup -- --apply  creates what is missing
 *
 * Creates (only if missing, never changes or deletes anything else):
 *  - "DPO Card Payments" bank journal (code DPO): card payments land here, and
 *    it is cleared into the FNB account when DPO pays out.
 *  - "DPO test product" (DPO-TEST), so a live test order reaches Odoo.
 *
 * Checks that the journals the sync uses for layby EFT (BNK2, FNB) and cash
 * (CSH1) exist, and that a 15% sales tax exists.
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createOdooClient, odooConfigFromEnv } from "../lib/odoo";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

async function main() {
  const envFile = join(root, ".env.local");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const apply = process.argv.includes("--apply");
  const odoo = createOdooClient(odooConfigFromEnv(), { timeoutMs: 60_000 });
  console.log(apply ? "APPLY: creating what is missing." : "DRY RUN: nothing will be written. Add --apply to write.");

  const journals = await odoo.searchRead<{ id: number; code: string; name: string; type: string }>(
    "account.journal",
    [],
    ["code", "name", "type"],
    { context: { active_test: false } },
  );
  const byCode = new Map(journals.map((j) => [j.code, j]));

  for (const [code, why] of [
    ["BNK2", "FNB account, layby EFT payments"],
    ["CSH1", "cash, layby cash payments"],
  ] as const) {
    const j = byCode.get(code);
    console.log(j ? `ok      journal ${code} "${j.name}" (${why})` : `MISSING journal ${code} (${why}) - payments of this kind will be flagged`);
  }

  if (byCode.has("DPO")) {
    console.log(`ok      journal DPO "${byCode.get("DPO")!.name}"`);
  } else if (!apply) {
    console.log(`create  journal DPO "DPO Card Payments" (bank)`);
  } else {
    const [id] = await odoo.create(
      "account.journal",
      [{ name: "DPO Card Payments", code: "DPO", type: "bank" }],
      { tracking_disable: true, mail_create_nolog: true },
    );
    console.log(`created journal DPO "DPO Card Payments" (id ${id})`);
  }

  // Card payments post straight to the DPO journal's own account (money held by
  // DPO until payout), so website invoices show Paid. Without this, Odoo 20
  // makes no accounting entry for the payment.
  const [dpo] = await odoo.searchRead<{ id: number; default_account_id: [number, string] | false }>(
    "account.journal",
    [["code", "=", "DPO"]],
    ["default_account_id"],
  );
  if (dpo?.default_account_id) {
    const lines = await odoo.searchRead<{ id: number; payment_account_id: [number, string] | false }>(
      "account.payment.method.line",
      [["journal_id", "=", dpo.id], ["payment_type", "=", "inbound"]],
      ["payment_account_id"],
    );
    const missing = lines.filter((l) => !l.payment_account_id);
    if (!missing.length) console.log("ok      DPO card payments post to the DPO account");
    else if (!apply) console.log(`set     DPO card payments to post to ${dpo.default_account_id[1]}`);
    else {
      await odoo.write("account.payment.method.line", missing.map((l) => l.id), { payment_account_id: dpo.default_account_id[0] });
      console.log(`set     DPO card payments post to ${dpo.default_account_id[1]}`);
    }
  }

  // The website's DPO test product, so a live test order flows like a real one.
  const test = await odoo.searchRead<{ id: number }>("product.product", [["default_code", "=", "DPO-TEST"]], ["id"], {
    context: { active_test: false },
  });
  if (test.length) {
    console.log("ok      product DPO-TEST");
  } else if (!apply) {
    console.log(`create  product DPO-TEST "DPO test product" (service)`);
  } else {
    await odoo.create(
      "product.template",
      [{ name: "DPO test product", type: "service", default_code: "DPO-TEST", sale_ok: true, purchase_ok: false, list_price: 0 }],
      { tracking_disable: true, mail_create_nolog: true },
    );
    console.log(`created product DPO-TEST "DPO test product"`);
  }

  const taxes = await odoo.searchRead<{ name: string; amount: number }>(
    "account.tax",
    [["type_tax_use", "=", "sale"], ["amount_type", "=", "percent"], ["price_include", "=", false]],
    ["name", "amount"],
  );
  console.log(taxes.some((t) => Math.abs(t.amount - 15) < 0.001) ? "ok      15% sales tax" : "MISSING 15% sales tax");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
