import { NextResponse } from "next/server";
import { formatChargeNad } from "@/lib/format";
import { escapeHtml } from "@/lib/html-escape";
import { metaSiteUrl } from "@/lib/meta/site";
import { staffRecipients } from "@/lib/order-notify";
import { sendEmail } from "@/lib/resend-pdf";
import { createRequestClient } from "@/lib/supabase/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Signed-in creator asks to be paid what they are owed. The database checks everything
 * (request_my_creator_payout); this route then emails staff. A failed email never undoes the request.
 * DELETE cancels the open request.
 */
export async function POST(req: Request) {
  const supabase = await createRequestClient(req);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });

  let details = "";
  try {
    const body = (await req.json()) as { payoutDetails?: unknown };
    details = String(body.payoutDetails ?? "").trim();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const { data: request, error } = await supabase.rpc("request_my_creator_payout", { p_payout_details: details });
  if (error || !request) {
    const status =
      error?.code === "42501" ? 403 : error?.code === "23505" ? 409 : error?.code === "22023" || error?.code === "P0002" ? 400 : 500;
    if (status === 500) console.error("creator payout request", error?.message);
    return NextResponse.json(
      { error: status === 500 ? "Could not send your request. Try again." : error?.message, code: error?.code },
      { status },
    );
  }

  const { data: dash } = await supabase.rpc("my_creator_dashboard");
  const creator = (dash ?? {}) as { name?: string; slug?: string };
  const amount = formatChargeNad(Number(request.amount));
  const name = creator.name || user.email || "A creator";
  const adminUrl = `${metaSiteUrl().replace(/\/+$/, "")}/admin/creators/${request.creator_id}`;

  const to = staffRecipients();
  if (to.length) {
    try {
      await sendEmail({
        to,
        subject: `Creator payout request: ${name} – ${amount}`,
        text: `${name} (${user.email}) asked to be paid ${amount}.\n\nPayout details:\n${request.payout_details}\n\nSend the money, then record the payout: ${adminUrl}`,
        html: `<p><strong>${escapeHtml(name)}</strong> (${escapeHtml(user.email ?? "")}) asked to be paid <strong>${escapeHtml(amount)}</strong>.</p>
<p>Payout details:<br>${escapeHtml(request.payout_details).replace(/\n/g, "<br>")}</p>
<p>Send the money, then record the payout: <a href="${escapeHtml(adminUrl)}">${escapeHtml(adminUrl)}</a></p>`,
      });
    } catch (err) {
      console.error("creator payout request email", err instanceof Error ? err.message : err);
    }
  }

  return NextResponse.json({ ok: true, amount: Number(request.amount) });
}

export async function DELETE(req: Request) {
  const supabase = await createRequestClient(req);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const { error } = await supabase.rpc("cancel_my_creator_payout_request");
  if (error) {
    console.error("creator payout cancel", error.message);
    return NextResponse.json({ error: "Could not cancel. Try again." }, { status: error.code === "42501" ? 403 : 500 });
  }
  return NextResponse.json({ ok: true });
}
