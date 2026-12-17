import "server-only";

export type TrackingEvent = { at: string; description: string; location?: string };
export type LiveTracking = {
  status: "pre-transit" | "transit" | "delivered" | "failure" | "unknown";
  description: string;
  eta?: string;
  /** Where DHL is taking the parcel (city), when DHL says. */
  destination?: string;
  events: TrackingEvent[];
};

type DhlPlace = { address?: { addressLocality?: string } };
type DhlEvent = {
  timestamp?: string;
  statusCode?: string;
  status?: string;
  description?: string;
  remark?: string;
  location?: DhlPlace;
};
type DhlShipment = {
  status?: DhlEvent;
  estimatedTimeOfDelivery?: string;
  destination?: DhlPlace;
  events?: DhlEvent[];
};

const STATUSES = new Set(["pre-transit", "transit", "delivered", "failure"]);

function clean(value?: string) {
  const v = (value ?? "").replace(/\s+/g, " ").trim();
  return v || undefined;
}

/** "WINDHOEK - NAMIBIA" -> "Windhoek, Namibia". Leaves mixed-case names alone. */
export function tidyPlace(value?: string) {
  const v = clean(value);
  if (!v) return undefined;
  const parts = v.split(/\s+-\s+/).map((part) =>
    part === part.toUpperCase() ? part.toLowerCase().replace(/(^|[\s'(/-])\p{L}/gu, (c) => c.toUpperCase()) : part,
  );
  return parts.join(", ");
}

function mapEvent(e: DhlEvent): TrackingEvent | null {
  if (!e.timestamp || Number.isNaN(Date.parse(e.timestamp))) return null;
  const raw = clean(e.location?.address?.addressLocality);
  let description = clean(e.description) || clean(e.status) || clean(e.remark) || "";
  // "Arrived at Delivery Facility in WINDHOEK - NAMIBIA": the place is shown on its own line.
  if (raw) {
    const esc = raw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    description = description.replace(new RegExp(`\\s+(in|at|from|to)\\s+${esc}\\s*$`, "i"), "");
  }
  return { at: e.timestamp, description, location: tidyPlace(raw) };
}

/** Pure mapping from DHL's JSON, exported for tests. */
export function mapDhlShipment(s: DhlShipment): LiveTracking {
  const code = s.status?.statusCode ?? "unknown";
  const events = (s.events ?? [])
    .map(mapEvent)
    .filter((e): e is TrackingEvent => Boolean(e?.description))
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, 30);
  return {
    status: (STATUSES.has(code) ? code : "unknown") as LiveTracking["status"],
    description: events[0]?.description || clean(s.status?.description) || clean(s.status?.status) || "",
    eta: s.estimatedTimeOfDelivery && !Number.isNaN(Date.parse(s.estimatedTimeOfDelivery)) ? s.estimatedTimeOfDelivery : undefined,
    destination: tidyPlace(s.destination?.address?.addressLocality),
    events,
  };
}

/**
 * Live status from DHL's Shipment Tracking – Unified API.
 * Returns null when no DHL_API_KEY is set, DHL doesn't know the number yet, or DHL is down.
 * Successful answers are cached 30 minutes per tracking number to stay inside DHL's daily quota.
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
    const data = (await res.json()) as { shipments?: DhlShipment[] };
    const s = data.shipments?.[0];
    return s ? mapDhlShipment(s) : null;
  } catch (err) {
    console.error("dhl tracking", err instanceof Error ? err.message : err);
    return null;
  }
}
