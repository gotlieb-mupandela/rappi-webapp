import assert from "node:assert/strict";
import test from "node:test";
import { mapDhlShipment, tidyPlace } from "../lib/dhl";
import { deliveredToCustomer } from "../lib/parcel-sync";
import { formatScanTime, isDhl, orderTrackPath, trackingUrl } from "../lib/tracking";

// Shape of a DHL Shipment Tracking – Unified answer (Express).
const shipment = {
  id: "1234567890",
  service: "express",
  destination: { address: { addressLocality: "WINDHOEK - NAMIBIA" } },
  status: { timestamp: "2026-12-15T09:12:00", statusCode: "transit", status: "transit", description: "Arrived at Delivery Facility in WINDHOEK - NAMIBIA" },
  estimatedTimeOfDelivery: "2026-12-17T18:00:00Z",
  events: [
    { timestamp: "2026-12-10T09:00:00", location: { address: { addressLocality: "MADRID - SPAIN" } }, description: "Shipment picked up" },
    { timestamp: "2026-12-15T09:12:00", location: { address: { addressLocality: "WINDHOEK - NAMIBIA" } }, description: "Arrived at Delivery Facility" },
    { timestamp: "not a date", description: "junk" },
    { timestamp: "2026-12-12T03:05:00", location: { address: { addressLocality: "LEIPZIG - GERMANY" } }, description: "  Departed   Facility " },
  ],
};

test("maps DHL JSON: newest event first, junk dropped, text tidied", () => {
  const live = mapDhlShipment(shipment);
  assert.equal(live.status, "transit");
  assert.equal(live.destination, "Windhoek, Namibia");
  assert.equal(live.description, "Arrived at Delivery Facility");
  assert.equal(live.events[0].location, "Windhoek, Namibia");
  assert.equal(live.eta, "2026-12-17T18:00:00Z");
  assert.deepEqual(live.events.map((e) => e.description), ["Arrived at Delivery Facility", "Departed Facility", "Shipment picked up"]);
  assert.equal(mapDhlShipment({ status: { statusCode: "weird" } }).status, "unknown");
  assert.equal(mapDhlShipment({}).events.length, 0);
});

test("auto-delivered only when DHL delivered in the customer's town", () => {
  const delivered = (place: string) =>
    mapDhlShipment({
      status: { statusCode: "delivered", description: "Delivered" },
      destination: { address: { addressLocality: place } },
      events: [{ timestamp: "2026-12-16T11:20:00", description: "Delivered", location: { address: { addressLocality: place } } }],
    });
  assert.equal(deliveredToCustomer(delivered("WINDHOEK - NAMIBIA"), "Windhoek"), true);
  assert.equal(deliveredToCustomer(delivered("WINDHOEK - NAMIBIA"), "Klein Windhoek"), true);
  assert.equal(deliveredToCustomer(delivered("WALVIS BAY - NAMIBIA"), "Windhoek"), false); // Joma -> hub parcel
  assert.equal(deliveredToCustomer(delivered("WINDHOEK - NAMIBIA"), ""), false);
  assert.equal(deliveredToCustomer(mapDhlShipment(shipment), "Windhoek"), false); // still in transit
  assert.equal(deliveredToCustomer(null, "Windhoek"), false);
});

test("DHL detection and links", () => {
  assert.equal(isDhl("DHL Express", "123"), true);
  assert.equal(isDhl("", "1234567890"), true);
  assert.equal(isDhl("", "00340434292135100186"), true);
  assert.equal(isDhl(null, "0034043429213510018"), false);
  assert.equal(isDhl("Nampost Courier", "1234567890"), false);
  assert.equal(isDhl(null, "RR123456789NA"), false);
  assert.match(trackingUrl("DHL", " 12345 67890 ")!, /tracking-id=1234567890&/);
  assert.equal(trackingUrl("Nampost Courier", "RR1"), null);
  assert.equal(trackingUrl("DHL", ""), null);
  assert.equal(orderTrackPath("RSH1 2"), "/track?order=RSH1%202");
});

test("scan times: DHL local time shown as-is, UTC times in Namibian time", () => {
  assert.match(formatScanTime("2026-12-15T09:12:00", "en-GB"), /09:12/);
  assert.match(formatScanTime("2026-12-15T09:12:00Z", "en-GB"), /11:12/);
  assert.match(formatScanTime("2026-12-15T09:12:00+01:00", "en-GB"), /10:12/);
});

test("DHL place names and repeated places are tidied", () => {
  assert.equal(tidyPlace("WALVIS BAY - NAMIBIA"), "Walvis Bay, Namibia");
  assert.equal(tidyPlace("JOHANNESBURG - SOUTH AFRICA"), "Johannesburg, South Africa");
  assert.equal(tidyPlace("Leipzig"), "Leipzig");
  assert.equal(tidyPlace("  "), undefined);
  const live = mapDhlShipment({
    events: [{ timestamp: "2026-12-13T03:05:00", description: "Departed Facility in JOHANNESBURG - SOUTH AFRICA", location: { address: { addressLocality: "JOHANNESBURG - SOUTH AFRICA" } } }],
  });
  assert.equal(live.events[0].description, "Departed Facility");
  assert.equal(live.events[0].location, "Johannesburg, South Africa");
});
