/** Courier tracking helpers shared by the site, emails and the admin. */

/** True when the parcel is (or looks like) a DHL shipment. */
export function isDhl(courier?: string | null, trackingNumber?: string | null) {
  if (courier && /dhl/i.test(courier)) return true;
  const n = (trackingNumber ?? "").replace(/\s+/g, "");
  // 10 digits = DHL Express; 20 digits starting 00 or JJD... = DHL Parcel / eCommerce.
  return !courier && (/^\d{10}$/.test(n) || /^00\d{18}$/.test(n) || /^JJD\d+/i.test(n));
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

/**
 * DHL sends local times, sometimes without a UTC offset ("2026-12-15T09:12:00").
 * Those are shown as-is; times with an offset are shown in Namibian time.
 */
export function formatScanTime(iso: string, locale: string) {
  const hasZone = /(Z|[+-]\d{2}:?\d{2})$/i.test(iso);
  return new Intl.DateTimeFormat(locale, {
    timeZone: hasZone ? "Africa/Windhoek" : "UTC",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(hasZone ? iso : `${iso}Z`));
}
