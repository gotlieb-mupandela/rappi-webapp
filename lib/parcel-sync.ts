import "server-only";

import { fetchDhlTracking, type LiveTracking } from "@/lib/dhl";
import { notifyOrder } from "@/lib/order-notify";
import { orderPushPayload, sendPushToUser } from "@/lib/push";
import { createAdminClient } from "@/lib/supabase/admin";
import { isDhl } from "@/lib/tracking";

/**
 * When DHL says a shipped order is delivered, mark it Delivered and send the
 * usual "Delivered" email + push. Only moves shipped -> delivered, once.
 */
export async function markDeliveredIfDhlSaysSo(orderId: string, live: LiveTracking | null) {
  if (live?.status !== "delivered") return false;
  const admin = createAdminClient();
  const { data: order } = await admin
    .from("orders")
    .update({ status: "delivered" })
    .eq("id", orderId)
    .eq("status", "shipped")
    .select("id, user_id, country")
    .maybeSingle();
  if (!order) return false;
  try {
    await notifyOrder(order.id, "delivered");
  } catch (err) {
    console.error("parcel delivered email", err);
  }
  if (order.user_id) {
    try {
      await sendPushToUser(order.user_id, orderPushPayload({ orderId: order.id, status: "delivered", country: order.country }));
    } catch (err) {
      console.error("parcel delivered push", err);
    }
  }
  return true;
}

/** Check every shipped DHL order (last 60 days) and mark delivered ones. */
export async function syncDhlParcels() {
  if (!process.env.DHL_API_KEY) return { skipped: "DHL_API_KEY is not set" as const };
  const admin = createAdminClient();
  const { data: orders, error } = await admin
    .from("orders")
    .select("id, courier, tracking_number")
    .eq("status", "shipped")
    .not("tracking_number", "is", null)
    .gte("created_at", new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString())
    .limit(100);
  if (error) throw new Error(error.message);

  let checked = 0;
  const delivered: string[] = [];
  const problems: string[] = [];
  for (const o of orders ?? []) {
    if (!o.tracking_number || !isDhl(o.courier, o.tracking_number)) continue;
    const live = await fetchDhlTracking(o.tracking_number);
    checked++;
    if (live?.status === "failure") problems.push(o.id);
    if (await markDeliveredIfDhlSaysSo(o.id, live)) delivered.push(o.id);
  }
  return { checked, delivered, problems };
}
