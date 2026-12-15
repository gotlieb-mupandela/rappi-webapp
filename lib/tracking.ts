/** Courier tracking helpers shared by the site, emails and the admin. */

/** True when the parcel is (or looks like) a DHL shipment. */
export function isDhl(courier?: string | null, trackingNumber?: string | null) {
  if (courier && /dhl/i.test(courier)) return true;
  const n = (trackingNumber ?? "").replace(/\s+/g, "");
  return !courier && (/^\d{10}$/.test(n) || /^JJD\d+/i.test(n));
}

/** Public tracking page on the courier's site, or null when we don't know the courier. */
export function trackingUrl(courier?: string | null, trackingNumber?: string | null) {
  const n = (trackingNumber ?? "").replace(/\s+/g, "");
  if (!n) return null;
  if (isDhl(courier, n)) {
    return `https://www.dhl.com/na-en/home/tracking.html?tracking-id=${encodeURIComponent(n)}&submit=1`;
  }
  return null;
}

/** Our own tracking page for an order (works for guests too). */
export function orderTrackPath(orderId: string) {
  return `/track?order=${encodeURIComponent(orderId)}`;
}
