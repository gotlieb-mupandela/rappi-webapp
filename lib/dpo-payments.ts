import { verifyToken } from "@/lib/dpo";
import {
  DPO_CANCEL_CONFIRMING,
  commitPendingCancel,
  decideCancelAfterVerify,
  dpoPaymentTotalMatches,
  dpoReferencesMatch,
  resolveDpoPaymentAccess,
  type DpoPaymentTrust,
} from "@/lib/dpo-payment-access";
import { createOrderFromPayment } from "@/lib/dpo-orders";
import { fulfillLaybyPayment, paymentLaybyInfo } from "@/lib/layby-server";
import { sendOrderInvoice } from "@/lib/invoice-email";
import { COUPON_CODE, redeemCoupon } from "@/lib/opening";
import { notifyOrder } from "@/lib/order-notify";
import { syncOrderSoon } from "@/lib/odoo-sync-soon";
import { revalidateCatalog } from "@/lib/admin/revalidate-catalog";
import { sendMetaPurchaseCapi } from "@/lib/meta/capi";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/database.types";

type Payment = Database["public"]["Tables"]["payments"]["Row"];

export type DpoFulfillResult = {
  ok: boolean;
  status: Payment["status"];
  message: string;
  payment: Payment | null;
  orderId: string | null;
  /** Set when the payment was a layby deposit or instalment. */
  laybyId?: string | null;
};

function statusForResult(result: string | null): Payment["status"] {
  switch (result) {
    case "000":
    case "001":
      return "paid";
    case "901":
      return "declined";
    case "903":
      return "expired";
    case "904":
      return "cancelled";
    case "900":
    case "003":
    case "007":
      return "pending";
    default:
      return "error";
  }
}

function paidMessage(result: string | null, explanation: string | null) {
  if (result === "001") return "Card authorized";
  return explanation ?? "Transaction Paid";
}

async function withOrder(payment: Payment | null, message: string, extra: Omit<DpoFulfillResult, "message" | "payment" | "orderId">): Promise<DpoFulfillResult> {
  let orderId = payment?.order_id ?? null;
  const layby = paymentLaybyInfo(payment);
  if (payment && layby) {
    // Layby deposit opens the layby (stock reserved); an instalment adds to it. When fully paid,
    // the usual invoice and staff sale email go out from fulfillLaybyPayment.
    if (extra.ok && extra.status === "paid") {
      try {
        const r = await fulfillLaybyPayment(payment, layby);
        syncOrderSoon(r.orderId);
        return { ...extra, message, payment, orderId: r.orderId, laybyId: r.laybyId };
      } catch (err) {
        console.error("layby fulfil", payment.id, err);
      }
    }
    return { ...extra, message, payment, orderId, laybyId: layby.kind === "instalment" ? layby.laybyId : null };
  }
  if (payment && extra.ok && extra.status === "paid") {
    const newOrder = !payment.order_id;
    try {
      orderId = (await createOrderFromPayment(payment)) ?? orderId;
    } catch {
      orderId = payment.order_id;
    }
    if (newOrder && orderId) {
      // The sale reduced stock: refresh the cached catalogue so sold-out sizes show.
      try {
        revalidateCatalog();
      } catch (err) {
        console.error("catalog refresh after order", err);
      }
    }
    if (newOrder && orderId) {
      const code = String((payment.payload as { discountCode?: unknown } | null)?.discountCode ?? "");
      if (COUPON_CODE.test(code)) {
        try {
          await redeemCoupon(code, "online", "online", orderId);
        } catch (err) {
          console.error("opening coupon redeem", err);
        }
      }
    }
    if (newOrder && orderId) syncOrderSoon(orderId);
    if (orderId) {
      try {
        await sendOrderInvoice(orderId);
      } catch (err) {
        console.error("invoice email", err);
      }
      try {
        await notifyOrder(orderId, "staff_new_order");
      } catch (err) {
        console.error("staff new order email", err);
      }
    }
  }
  return { ...extra, message, payment, orderId };
}

async function loadPayment(transToken: string | null, companyRef: string | null, tokenOnly: boolean) {
  const admin = createAdminClient();
  if (transToken) {
    const { data } = await admin
      .from("payments")
      .select("*")
      .eq("trans_token", transToken)
      .maybeSingle();
    if (data) return data;
  }
  if (tokenOnly || !companyRef) return null;
  const { data } = await admin.from("payments").select("*").eq("company_ref", companyRef).maybeSingle();
  return data ?? null;
}

const PAYMENT_NOT_FOUND: DpoFulfillResult = {
  ok: false,
  status: "error",
  message: "Payment not found.",
  payment: null,
  orderId: null,
};

async function authorizePayment(input: {
  transToken?: string | null;
  companyRef?: string | null;
  userId?: string | null;
  trusted?: DpoPaymentTrust;
}) {
  return resolveDpoPaymentAccess(input, {
    loadPayment,
    verifyToken,
  });
}

export async function fulfillDpoPayment(input: {
  transToken?: string | null;
  companyRef?: string | null;
  userId?: string | null;
  trusted?: DpoPaymentTrust;
}): Promise<DpoFulfillResult> {
  const access = await authorizePayment(input);
  if (!access) return PAYMENT_NOT_FOUND;
  const payment = access.payment;
  if (payment.status === "paid") {
    return withOrder(payment, "Already paid.", { ok: true, status: "paid" });
  }

  const token = access.transToken || payment.trans_token;
  if (!token) {
    return {
      ok: false,
      status: "error",
      message: "Missing transaction token.",
      payment,
      orderId: payment.order_id,
    };
  }

  const verified = access.verification ?? (await verifyToken(token));
  if (!dpoReferencesMatch(payment, verified)) return PAYMENT_NOT_FOUND;
  const admin = createAdminClient();
  const nextStatus = statusForResult(verified.result);

  if (nextStatus === "paid") {
    if (!dpoPaymentTotalMatches(payment, verified)) {
      await admin
        .from("payments")
        .update({
          status: "error",
          verify_result: verified.result,
          raw_verify: verified.raw,
          trans_ref: verified.transRef ?? payment.trans_ref,
        })
        .eq("id", payment.id)
        .neq("status", "paid");
      return {
        ok: false,
        status: "error",
        message: "Paid amount or currency did not match.",
        payment,
        orderId: null,
      };
    }

    const { data: updated } = await admin
      .from("payments")
      .update({
        status: "paid",
        verify_result: verified.result,
        raw_verify: verified.raw,
        trans_token: token,
        trans_ref: verified.transRef ?? payment.trans_ref,
        paid_at: new Date().toISOString(),
      })
      .eq("id", payment.id)
      .select("*")
      .single();

    if (updated?.status !== "paid") throw new Error("Could not save payment confirmation.");
    try {
      await sendMetaPurchaseCapi(updated);
    } catch (err) {
      console.error("Meta CAPI Purchase error", err);
    }

    return withOrder(
      updated,
      paidMessage(verified.result, verified.explanation),
      { ok: true, status: "paid" },
    );
  }

  await admin
    .from("payments")
    .update({
      status: nextStatus,
      verify_result: verified.result,
      raw_verify: verified.raw,
      trans_token: token,
      trans_ref: verified.transRef ?? payment.trans_ref,
    })
    .eq("id", payment.id)
    .neq("status", "paid");

  return {
    ok: false,
    status: nextStatus,
    message: verified.explanation ?? `DPO result ${verified.result ?? "unknown"}`,
    payment,
    orderId: payment.order_id,
  };
}

export async function cancelDpoPayment(input: {
  transToken?: string | null;
  companyRef?: string | null;
  userId?: string | null;
  trusted?: DpoPaymentTrust;
}): Promise<DpoFulfillResult> {
  const access = await authorizePayment(input);
  if (!access) return PAYMENT_NOT_FOUND;
  const payment = access.payment;
  if (payment.status === "paid") {
    return withOrder(payment, "Already paid.", { ok: true, status: "paid" });
  }
  if (payment.status !== "pending") {
    return {
      ok: true,
      status: payment.status,
      message: `Payment is ${payment.status}.`,
      payment,
      orderId: payment.order_id,
    };
  }

  const decided = await decideCancelAfterVerify({
    payment,
    verify: async () => {
      if (access.verification) return access.verification;
      const token = access.transToken || payment.trans_token;
      if (!token) return null;
      const verified = await verifyToken(token);
      return dpoReferencesMatch(payment, verified) ? verified : null;
    },
  });
  if (!decided.update) {
    if (decided.outcome.status === "paid") {
      return {
        ok: true,
        status: "paid",
        message: decided.verifyResult?.trim() === "001" ? "Card authorized" : "Already paid.",
        payment,
        orderId: payment.order_id,
      };
    }
    if (decided.outcome.confirming) {
      return {
        ok: true,
        status: payment.status,
        message: DPO_CANCEL_CONFIRMING,
        payment,
        orderId: payment.order_id,
      };
    }
    return {
      ok: true,
      status: payment.status,
      message: `Payment is ${payment.status}.`,
      payment,
      orderId: payment.order_id,
    };
  }

  const admin = createAdminClient();
  const settled = await commitPendingCancel({
    update: decided.update,
    writeIfPending: async (update) => {
      const { data, error } = await admin
        .from("payments")
        .update(update)
        .eq("id", payment.id)
        .eq("status", "pending")
        .select("*");
      if (error) throw error;
      return data?.[0] ?? null;
    },
    reread: async () => {
      const { data, error } = await admin.from("payments").select("*").eq("id", payment.id).maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  if (!settled.payment || settled.status === "pending") {
    return {
      ok: true,
      status: "pending",
      message: DPO_CANCEL_CONFIRMING,
      payment: settled.payment ?? payment,
      orderId: settled.payment?.order_id ?? payment.order_id,
    };
  }
  if (settled.status === "paid") {
    return {
      ok: true,
      status: "paid",
      message: "Already paid.",
      payment: settled.payment,
      orderId: settled.payment.order_id,
    };
  }
  if (settled.status === "cancelled") {
    return {
      ok: true,
      status: "cancelled",
      message: "Payment cancelled.",
      payment: settled.payment,
      orderId: settled.payment.order_id,
    };
  }
  return {
    ok: true,
    status: settled.status,
    message: `Payment is ${settled.status}.`,
    payment: settled.payment,
    orderId: settled.payment.order_id,
  };
}

/**
 * A payment confirmed outside DPO (staff marked an EFT as received). Runs the same
 * steps as a paid card payment: order, stock, coupon, Odoo, invoice and staff email.
 */
export async function completeConfirmedPayment(payment: Payment, message = "EFT received"): Promise<DpoFulfillResult> {
  return withOrder(payment, message, { ok: true, status: "paid" });
}
