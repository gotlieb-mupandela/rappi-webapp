import "server-only";

export type TrackingEvent = { at: string; description: string; location?: string };
export type LiveTracking = {
  status: "pre-transit" | "transit" | "delivered" | "failure" | "unknown";
  description: string;
  eta?: string;
  events: TrackingEvent[];
};

type DhlEvent = {
  timestamp?: string;
  statusCode?: string;
  status?: string;
  description?: string;
  location?: { address?: { addressLocality?: string } };
};

const STATUSES = new Set(["pre-transit", "transit", "delivered", "failure"]);

function mapEvent(e: DhlEvent): TrackingEvent | null {
  if (!e.timestamp) return null;
  return {
    at: e.timestamp,
    description: (e.description || e.status || "").trim(),
    location: e.location?.address?.addressLocality?.trim() || undefined,
  };
}

/**
 * Live status from DHL's Shipment Tracking – Unified API.
 * Returns null when no DHL_API_KEY is set, DHL doesn't know the number yet, or DHL is down.
 * Cached 30 minutes per tracking number to stay inside DHL's daily quota.
 */
export async function fetchDhlTracking(trackingNumber: string): Promise<LiveTracking | null> {
  const key = process.env.DHL_API_KEY;
  const n = trackingNumber.replace(/\s+/g, "");
  if (!key || !n) return null;
  try {
    const res = await fetch(`https://api-eu.dhl.com/track/shipments?trackingNumber=${encodeURIComponent(n)}`, {
      headers: { "DHL-API-Key": key, Accept: "application/json" },
      next: { revalidate: 1800 },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      if (res.status !== 404) console.error("dhl tracking", res.status);
      return null;
    }
    const data = (await res.json()) as {
      shipments?: Array<{ status?: DhlEvent; estimatedTimeOfDelivery?: string; events?: DhlEvent[] }>;
    };
    const s = data.shipments?.[0];
    if (!s) return null;
    const code = s.status?.statusCode ?? "unknown";
    return {
      status: (STATUSES.has(code) ? code : "unknown") as LiveTracking["status"],
      description: (s.status?.description || s.status?.status || "").trim(),
      eta: s.estimatedTimeOfDelivery || undefined,
      events: (s.events ?? []).map(mapEvent).filter((e): e is TrackingEvent => Boolean(e)).slice(0, 30),
    };
  } catch (err) {
    console.error("dhl tracking", err);
    return null;
  }
}
