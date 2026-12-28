import { NextResponse } from "next/server";
import { emailCustomer, markEftPaymentPaid } from "@/lib/customer-requests";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const maxDuration = 60;

const RETURN_STATUSES = ["requested", "approved", "rejected", "received", "refunded", "exchanged", "closed"];
const PROOF_STATUSES = ["submitted", "accepted", "rejected"];
const QUOTE_STATUSES = ["new", "quoted", "accepted", "declined", "closed"];

async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: isAdmin } = await supabase.rpc("is_admin");
  return isAdmin ? user : null;
}

/** GET ?proof=<id>: open a proof-of-payment file (short signed URL). */
export async function GET(req: Request) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Not authorized." }, { status: 403 });
  const id = new URL(req.url).searchParams.get("proof") ?? "";
  const admin = createAdminClient();
  const { data: proof } = await admin.from("payment_proofs").select("file_path").eq("id", id).maybeSingle();
  if (!proof?.file_path) return NextResponse.json({ error: "No file." }, { status: 404 });
  const { data } = await admin.storage.from("payment-proofs").createSignedUrl(proof.file_path, 120);
  if (!data?.signedUrl) return NextResponse.json({ error: "Could not open the file." }, { status: 500 });
  return NextResponse.redirect(data.signedUrl);
}

/**
 * Staff actions for customer self-service requests (mostly from the MCP):
 * eft_paid / eft_cancel { id: payment id }, proof { id, status, note },
 * return { id, status, note }, quote { id, status }.
 */
export async function POST(req: Request) {
  const user = await requireAdmin();
  if (!user) return NextResponse.json({ error: "Not authorized." }, { status: 403 });
  let body: { action?: string; id?: string; status?: string; note?: string } = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const id = String(body.id ?? "").trim();
  const status = String(body.status ?? "").trim();
  const note = String(body.note ?? "").trim().slice(0, 1000);
  const by = user.email ?? "staff";
  const admin = createAdminClient();
  const now = new Date().toISOString();

  switch (body.action) {
    case "eft_paid": {
      const result = await markEftPaymentPaid(id, by);
      if (!result.ok) return NextResponse.json({ error: result.error }, { status: 400 });
      return NextResponse.json({ ok: true, orderId: result.orderId });
    }
    case "eft_cancel": {
      const { data } = await admin
        .from("payments")
        .update({ status: "cancelled" })
        .eq("id", id)
        .eq("provider", "eft")
        .eq("status", "pending")
        .select("customer_email, company_ref")
        .maybeSingle();
      if (!data) return NextResponse.json({ error: "No pending EFT payment with that id." }, { status: 400 });
      if (data.customer_email) {
        await emailCustomer(data.customer_email, `EFT order ${data.company_ref} cancelled`, [
          `We cancelled EFT order ${data.company_ref} because we did not receive payment.`,
          note ? note : "If you already paid, reply to this email with your proof of payment.",
        ]);
      }
      return NextResponse.json({ ok: true });
    }
    case "proof": {
      if (!PROOF_STATUSES.includes(status)) return NextResponse.json({ error: "Unknown status." }, { status: 400 });
      const { error } = await admin.from("payment_proofs").update({ status, staff_note: note, updated_at: now }).eq("id", id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true });
    }
    case "return": {
      if (!RETURN_STATUSES.includes(status)) return NextResponse.json({ error: "Unknown status." }, { status: 400 });
      const { data: row, error } = await admin
        .from("return_requests")
        .update({ status, staff_note: note, updated_at: now })
        .eq("id", id)
        .select("id, order_id, user_id")
        .maybeSingle();
      if (error || !row) return NextResponse.json({ error: error?.message ?? "Request not found." }, { status: 400 });
      const { data: order } = await admin.from("orders").select("email").eq("id", row.order_id).maybeSingle();
      if (order?.email) {
        await emailCustomer(order.email, `Your return request ${row.id}: ${status}`, [
          `Order ${row.order_id}, request ${row.id} is now: ${status}.`,
          note,
        ].filter(Boolean));
      }
      return NextResponse.json({ ok: true });
    }
    case "quote": {
      if (!QUOTE_STATUSES.includes(status)) return NextResponse.json({ error: "Unknown status." }, { status: 400 });
      const { error } = await admin.from("teamwear_quotes").update({ status }).eq("id", id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true });
    }
    default:
      return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  }
}
