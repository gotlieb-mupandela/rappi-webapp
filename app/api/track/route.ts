import { NextResponse } from "next/server";
import { fetchDhlTracking } from "@/lib/dhl";
import { markDeliveredIfDhlSaysSo } from "@/lib/parcel-sync";
import { consumeRateLimit, requestIp } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { isDhl, trackingUrl } from "@/lib/tracking";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Public order tracking: order number + checkout email (guests have no account).
 * Returns only status and parcel info, never the address or items.
 */
export async function POST(req: Request) {
  let body: { orderId?: unknown; email?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const orderId = String(body.orderId ?? "").trim().toUpperCase().slice(0, 40);
  const email = String(body.email ?? "").trim().toLowerCase().slice(0, 200);
  if (!orderId || !email) {
    return NextResponse.json({ error: "Enter your order number and email." }, { status: 400 });
  }

  const allowed = await consumeRateLimit(`order-track:${requestIp(req)}`, 30, 3600).catch(() => false);
  if (!allowed) {
    return NextResponse.json({ error: "Too many tries. Please wait a bit and try again." }, { status: 429 });
  }

  const { data: order } = await createAdminClient()
    .from("orders")
    .select("id, email, city, status, created_at, due_at, shipping_method, courier, tracking_number")
    .eq("id", orderId)
    .maybeSingle();
  if (!order || order.email.trim().toLowerCase() !== email) {
    return NextResponse.json({ error: "We couldn't find an order with that number and email." }, { status: 404 });
  }

  const live =
    order.tracking_number && isDhl(order.courier, order.tracking_number)
      ? await fetchDhlTracking(order.tracking_number)
      : null;
  // A customer looking at a delivered parcel also closes the order (and gets the Delivered email).
  const status = (await markDeliveredIfDhlSaysSo(order, live)) ? "delivered" : order.status;

  return NextResponse.json(
    {
      id: order.id,
      status,
      createdAt: order.created_at,
      dueAt: order.due_at && new Date(order.due_at).getTime() > Date.now() ? order.due_at : null,
      pickup: /pickup/i.test(order.shipping_method ?? ""),
      courier: order.courier ?? (order.tracking_number && isDhl(null, order.tracking_number) ? "DHL" : null),
      trackingNumber: order.tracking_number,
      trackingUrl: trackingUrl(order.courier, order.tracking_number),
      live,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
