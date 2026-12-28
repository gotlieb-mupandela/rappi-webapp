import "server-only";

import { createToken, dpoPaymentUrl, formatDpoNetworkError, requestSiteUrl, splitName } from "@/lib/dpo";
import { dpoCurrency } from "@/lib/dpo-currency";
import type { DpoPaymentPayload } from "@/lib/dpo-payload";
import { laybyBalance, laybyPaymentLimits, money, validLaybyPayment } from "@/lib/layby";
import { createAdminClient } from "@/lib/supabase/admin";

export type LaybyCardPaymentResult =
  | { ok: true; paymentUrl: string; companyRef: string; transToken: string; amount: number; balanceAfter: number }
  | { ok: false; error: string; status: number };

/** Starts a DPO card payment towards a customer's own active layby. Used by the website and the MCP. */
export async function startLaybyCardPayment(laybyId: string, userId: string, rawAmount: unknown): Promise<LaybyCardPaymentResult> {
  const id = laybyId.trim().toUpperCase();
  const admin = createAdminClient();
  const { data: layby } = await admin.from("laybys").select("*").eq("id", id).maybeSingle();
  if (!layby || layby.user_id !== userId) return { ok: false, error: "Layby not found.", status: 404 };
  if (layby.status !== "active") {
    return { ok: false, error: layby.status === "paid" ? "This layby is already paid." : "This layby was cancelled.", status: 400 };
  }

  const amount = money(Number(rawAmount));
  if (!validLaybyPayment(layby, amount)) {
    const { min, max } = laybyPaymentLimits(layby);
    return { ok: false, error: `Enter an amount from N$${min.toFixed(2)} to N$${max.toFixed(2)}.`, status: 400 };
  }

  const companyRef = `RSH-${crypto.randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase()}`;
  const { firstName, lastName } = splitName(layby.name);
  const currency = dpoCurrency();
  let created;
  try {
    created = await createToken({
      companyRef,
      amount,
      currency,
      description: `Layby ${layby.id} payment ${companyRef}`,
      customer: { firstName, lastName, email: layby.email, phone: layby.phone ?? undefined, country: "Namibia" },
      siteUrl: requestSiteUrl(),
    });
  } catch (err) {
    return { ok: false, error: formatDpoNetworkError(err), status: 500 };
  }
  if (created.result !== "000" || !created.transToken) {
    return { ok: false, error: created.explanation?.trim() || "Could not start the payment.", status: 400 };
  }

  const payload: DpoPaymentPayload = {
    userId,
    email: layby.email,
    name: layby.name,
    phone: layby.phone ?? undefined,
    address: "",
    city: "",
    country: "Namibia",
    shippingMethod: "layby",
    shippingCost: 0,
    notes: "",
    lines: [],
    layby: { kind: "instalment", laybyId: layby.id },
  };
  const { error } = await admin.from("payments").insert({
    provider: "dpo",
    company_ref: companyRef,
    trans_token: created.transToken,
    trans_ref: created.transRef,
    product_code: layby.id,
    amount,
    currency,
    status: "pending",
    customer_email: layby.email,
    customer_name: layby.name,
    user_id: userId,
    payload,
  });
  if (error) return { ok: false, error: "Could not record payment.", status: 500 };

  return {
    ok: true,
    paymentUrl: dpoPaymentUrl(created.transToken),
    companyRef,
    transToken: created.transToken,
    amount,
    balanceAfter: money(laybyBalance(layby) - amount),
  };
}
