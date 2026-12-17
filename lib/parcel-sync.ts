import "server-only";

import { fetchDhlTracking, type LiveTracking } from "@/lib/dhl";
import { notifyOrder } from "@/lib/order-notify";
import { orderPushPayload, sendPushToUser } from "@/lib/push";
import { createAdminClient } from "@/lib/supabase/admin";
import { isDhl } from "@/lib/tracking";

const words = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 4);

/**
 * True when DHL delivered the parcel in the customer's town. Guards against a
 * Joma -> hub DHL number being pasted: that parcel "delivers" at our hub, not to the customer.
 */
export function deliveredToCustomer(live: LiveTracking | null, orderCity: string) {
  if (live?.status !== "delivered") return false;
  const city = words(orderCity);
  if (!city.length) return false;
  const places = [live.destination, live.events[0]?.location].filter(Boolean).join(" ");
  const seen = new Set(words(places));
  return city.some((w) => seen.has(w));
}

/**
 * When DHL says a shipped order was delivered to the customer's town, mark it
 * Delivered and send the usual "Delivered" email + push. Only moves shipped -> delivered, once.
 */
export async function markDeliveredIfDhlSaysSo(order: { id: string; city: string }, live: LiveTracking | null) {
  if (!deliveredToCustomer(live, order.city)) return false;
  const admin = createAdminClient();
  const { data: row } = await admin
    .from("orders")
    .update({ status: "delivered" })
    .eq("id", order.id)
    .eq("status", "shipped")
    .select("id, user_id, country")
    .maybeSingle();
  if (!row) return false;
  try {
    await notifyOrder(row.id, "delivered");
  } catch (err) {
    console.error("parcel delivered email", err);
  }
  if (row.user_id) {
    try {
      await sendPushToUser(row.user_id, orderPushPayload({ orderId: row.id, status: "delivered", country: row.country }));
    } catch (err) {
      console.error("parcel delivered push", err);
    }
  }
  return true;
}

/**
 * Daily: check shipped DHL orders (last 60 days). Marks delivered ones and
 * reports parcels staff should look at (DHL problem, or delivered somewhere else).
 */
export async function syncDhlParcels() {
  if (!process.env.DHL_API_KEY) return { skipped: "DHL_API_KEY is not set" as const };
  const admin = createAdminClient();
  const { data: orders, error } = await admin
    .from("orders")
    .select("id, city, courier, tracking_number")
    .eq("status", "shipped")
    .not("tracking_number", "is", null)
    .gte("created_at", new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString())
    .limit(100);
  if (error) throw new Error(error.message);

  let checked = 0;
  const delivered: string[] = [];
  const attention: string[] = [];
  for (const o of orders ?? []) {
    if (!o.tracking_number || !isDhl(o.courier, o.tracking_number)) continue;
    const live = await fetchDhlTracking(o.tracking_number);
    checked++;
    if (await markDeliveredIfDhlSaysSo(o, live)) delivered.push(o.id);
    else if (live?.status === "failure" || live?.status === "delivered") attention.push(o.id);
  }
  return { checked, delivered, attention };
}
