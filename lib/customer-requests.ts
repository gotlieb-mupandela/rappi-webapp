import "server-only";

import { bankDetailLines, eftBankDetails } from "@/lib/bank-details";
import { completeConfirmedPayment } from "@/lib/dpo-payments";
import { escapeHtml } from "@/lib/html-escape";
import { metaSiteUrl } from "@/lib/meta/site";
import { staffRecipients } from "@/lib/order-notify";
import { sendEmail } from "@/lib/resend-pdf";
import { createAdminClient } from "@/lib/supabase/admin";

function linesHtml(title: string, lines: string[], footer?: string) {
  const body = lines.map((l) => `<p style="margin:0 0 6px">${escapeHtml(l)}</p>`).join("");
  return `<div style="font-family:Arial,sans-serif;font-size:14px;color:#111"><h2 style="font-size:18px">${escapeHtml(title)}</h2>${body}${
    footer ? `<p style="margin-top:16px;color:#555">${escapeHtml(footer)}</p>` : ""
  }</div>`;
}

/** Short email to the staff inbox. Never throws: a failed alert must not fail the customer's request. */
export async function alertStaff(subject: string, lines: string[]) {
  const to = staffRecipients();
  if (!to.length) return false;
  try {
    await sendEmail({ to, subject, html: linesHtml(subject, lines, `Admin: ${metaSiteUrl()}/admin/requests`), text: lines.join("\n") });
    return true;
  } catch (err) {
    console.error("staff alert", subject, err);
    return false;
  }
}

/** Plain update email to a customer (e.g. return request decided). Never throws. */
export async function emailCustomer(to: string, subject: string, lines: string[]) {
  try {
    await sendEmail({ to, subject, html: linesHtml(subject, lines, "RAPPI Sports Hub"), text: lines.join("\n") });
    return true;
  } catch (err) {
    console.error("customer email", subject, err);
    return false;
  }
}

/** EFT payment instructions for the customer. Returns false when banking details are not configured. */
export async function sendEftInstructions(input: { to: string; name: string; reference: string; amount: number; what: string }) {
  const bank = eftBankDetails();
  if (!bank) return false;
  const lines = [
    `Hi ${input.name || "there"},`,
    `Thanks for your ${input.what}. Please pay N$${input.amount.toFixed(2)} by EFT into the account below.`,
    ...bankDetailLines(bank, input.reference),
    "Use the payment reference exactly as shown, so we can match your payment.",
    "We confirm your order and send your invoice once the payment reflects in our account.",
  ];
  try {
    await sendEmail({
      to: input.to,
      subject: `EFT payment details · ${input.reference}`,
      html: linesHtml("EFT payment details", lines, "RAPPI Sports Hub"),
      text: lines.join("\n"),
    });
    return true;
  } catch (err) {
    console.error("eft instructions email", err);
    return false;
  }
}

export type MarkEftPaidResult = { ok: true; orderId: string | null } | { ok: false; error: string };

/** Staff confirm that a pending EFT checkout was paid: creates the order like a card payment. */
export async function markEftPaymentPaid(paymentId: string, by: string): Promise<MarkEftPaidResult> {
  const admin = createAdminClient();
  const { data: updated, error } = await admin
    .from("payments")
    .update({ status: "paid", paid_at: new Date().toISOString(), verify_result: `EFT confirmed by ${by}`.slice(0, 120) })
    .eq("id", paymentId)
    .eq("provider", "eft")
    .eq("status", "pending")
    .select("*")
    .maybeSingle();
  if (error) return { ok: false, error: error.message };
  if (!updated) return { ok: false, error: "No pending EFT payment with that id." };

  const result = await completeConfirmedPayment(updated);
  if (!result.orderId) return { ok: false, error: "Payment saved as paid, but the order could not be created. Check the payment payload." };

  await admin
    .from("payment_proofs")
    .update({ status: "accepted", order_id: result.orderId, updated_at: new Date().toISOString() })
    .eq("payment_id", paymentId)
    .eq("status", "submitted");
  return { ok: true, orderId: result.orderId };
}
