import assert from "node:assert/strict";
import { test } from "node:test";
import {
  laybyBalance,
  laybyCancellableForNonPayment,
  laybyCancellation,
  laybyDeposit,
  laybyEligible,
  laybyPlan,
  laybyReminderDue,
  laybyState,
  laybySuggested,
  validLaybyPayment,
  addMonths,
} from "../lib/layby";

const opened = "2026-11-28T10:00:00Z";
const base = { status: "active", total: 1282, paid: 256.4, opened_at: opened, final_due_at: "2027-02-28T10:00:00Z", last_payment_at: opened };

test("deposit is 20% and the plan adds up", () => {
  assert.equal(laybyDeposit(1282), 256.4);
  const p = laybyPlan(1282, new Date(opened));
  assert.equal(p.balance, 1025.6);
  assert.ok(p.monthly * 3 >= p.balance && p.monthly * 3 - p.balance < 0.03);
  assert.equal(p.finalDue.toISOString().slice(0, 10), "2027-02-28");
});

test("eligibility: NAD and at least N$500 of merchandise", () => {
  // Net goods; the N$500 minimum counts VAT (15%): N$434 net = N$499.10, N$435 net = N$500.25.
  assert.equal(laybyEligible({ merchandise: 434, currency: "NAD" }), false);
  assert.equal(laybyEligible({ merchandise: 435, currency: "NAD" }), true);
  assert.equal(laybyEligible({ merchandise: 2000, currency: "EUR" }), false);
});

test("month ends are clamped", () => {
  assert.equal(addMonths(new Date("2027-01-31T00:00:00Z"), 1).toISOString().slice(0, 10), "2027-02-28");
});

test("payment limits: min N$100 unless the balance is smaller, never above the balance", () => {
  assert.equal(validLaybyPayment(base, 99), false);
  assert.equal(validLaybyPayment(base, 100), true);
  assert.equal(validLaybyPayment(base, 1025.6), true);
  assert.equal(validLaybyPayment(base, 1025.61), false);
  const almost = { ...base, paid: 1232 };
  assert.equal(laybyBalance(almost), 50);
  assert.equal(validLaybyPayment(almost, 50), true);
  assert.equal(validLaybyPayment(almost, 49), false);
});

test("cancellation fee is 30% of the total, capped at what was paid", () => {
  assert.deepEqual(laybyCancellation({ total: 1282, paid: 600 }), { fee: 384.6, refund: 215.4 });
  assert.deepEqual(laybyCancellation({ total: 1282, paid: 256.4 }), { fee: 256.4, refund: 0 });
  // Free within 7 days of opening (Electronic Transactions Act s35), or when the store waives it.
  const opened = { total: 1282, paid: 600, opened_at: "2026-12-01T10:00:00Z" };
  assert.deepEqual(laybyCancellation(opened, { now: new Date("2026-12-07T10:00:00Z") }), { fee: 0, refund: 600 });
  assert.deepEqual(laybyCancellation(opened, { now: new Date("2026-12-09T10:00:00Z") }), { fee: 384.6, refund: 215.4 });
  assert.deepEqual(laybyCancellation(opened, { waive: true, now: new Date("2027-02-01T10:00:00Z") }), { fee: 0, refund: 600 });
});

test("state: active, overdue after a missed month, expired after the final date, paid", () => {
  assert.equal(laybyState(base, new Date("2026-12-20T00:00:00Z")), "active");
  assert.equal(laybyState(base, new Date("2027-01-05T00:00:00Z")), "overdue");
  assert.equal(laybyState({ ...base, paid: 600 }, new Date("2027-01-05T00:00:00Z")), "active");
  assert.equal(laybyState(base, new Date("2027-03-01T00:00:00Z")), "expired");
  assert.equal(laybyState({ ...base, paid: 1282 }, new Date("2027-01-05T00:00:00Z")), "paid");
});

test("suggested payment keeps the customer on plan", () => {
  const s1 = laybySuggested(base, new Date("2026-12-01T00:00:00Z"));
  assert.ok(Math.abs(s1 - 341.87) < 0.02, String(s1));
  const s2 = laybySuggested(base, new Date("2027-01-27T00:00:00Z"));
  assert.ok(s2 > 680, String(s2));
});

test("reminders: 7 days before each monthly date, then expired notice", () => {
  assert.equal(laybyReminderDue(base, new Date("2026-12-10T00:00:00Z")), null);
  assert.equal(laybyReminderDue(base, new Date("2026-12-22T00:00:00Z"))?.kind, "reminder_1");
  assert.equal(laybyReminderDue(base, new Date("2027-02-25T00:00:00Z"))?.kind, "reminder_final");
  assert.equal(laybyReminderDue(base, new Date("2027-03-02T00:00:00Z"))?.kind, "expired_notice");
  assert.equal(laybyReminderDue({ ...base, status: "paid" }, new Date("2026-12-22T00:00:00Z")), null);
});

test("staff may cancel for non-payment after 3 months without payment or past the final date", () => {
  assert.equal(laybyCancellableForNonPayment(base, new Date("2027-02-01T00:00:00Z")), false);
  assert.equal(laybyCancellableForNonPayment(base, new Date("2027-02-28T10:00:01Z")), true);
  assert.equal(laybyCancellableForNonPayment({ ...base, status: "paid" }, new Date("2027-04-01T00:00:00Z")), false);
});

test("no layby on Black Friday sale items while the sale is on", async () => {
  const { laybyDealItems } = await import("../lib/checkout-quote");
  const ball = { code: "401735.208", name: "BALL J-PRO RUGBY", size: "T5", qty: 1, price: 587, deal: { name: "BALL J-PRO RUGBY WHITE ORANGE", category: "balls-bags", subcategory: "balls" } };
  const plain = { code: "999999.999", name: "Plain item", size: "M", qty: 1, price: 600, deal: { name: "Plain item", category: "accessories", subcategory: "other" } };
  const during = Date.parse("2026-12-01T12:00:00+02:00");
  const after = Date.parse("2026-12-20T12:00:00+02:00");
  assert.deepEqual(laybyDealItems([ball, plain], during), ["BALL J-PRO RUGBY WHITE ORANGE"]);
  assert.deepEqual(laybyDealItems([plain], during), []);
  assert.deepEqual(laybyDealItems([ball], after), []);
});

/** A real PNG (w x h, a diagonal black line) so the signature checks and PDF embed see genuine image bytes. */
async function testPng(w = 300, h = 100) {
  const { deflateSync } = await import("node:zlib");
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    const x = Math.floor((y / h) * w);
    const at = y * (w * 4 + 1) + 1 + x * 4;
    raw[at + 3] = 255;
  }
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${png.toString("base64")}`;
}

test("layby e-signature: full name, real PNG and the current terms version are required", async () => {
  const { parseLaybySignature, validSignatureName } = await import("../lib/layby-signature");
  const { LAYBY_TERMS_VERSION } = await import("../lib/layby-terms");
  const image = await testPng();
  const good = { name: "  Anna   Shikongo ", image, termsVersion: LAYBY_TERMS_VERSION };
  const ok = parseLaybySignature(good);
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.value.name, "Anna Shikongo");

  assert.equal(validSignatureName("Anna"), false);
  assert.equal(validSignatureName("Zoë O'Neil-Ndjoze"), true);
  assert.equal(validSignatureName("<b>Anna</b> X"), false);
  assert.equal(parseLaybySignature(null).ok, false);
  assert.equal(parseLaybySignature({ ...good, name: "Anna" }).ok, false);
  assert.equal(parseLaybySignature({ ...good, image: "data:image/jpeg;base64,AAAA" }).ok, false);
  assert.equal(parseLaybySignature({ ...good, image: "data:image/png;base64," + "A".repeat(400) }).ok, false, "not a PNG");
  assert.equal(parseLaybySignature({ ...good, image: "data:image/png;base64," + "A".repeat(130_000) }).ok, false, "too big");
  assert.equal(parseLaybySignature({ ...good, termsVersion: "old" }).ok, false, "stale terms version");
});

test("layby agreement PDF embeds the e-signature", async () => {
  const { buildLaybyPdf } = await import("../lib/layby-pdf");
  const { PDFDocument } = await import("pdf-lib");
  const base = {
    layby: {
      id: "LB-TEST1", order_id: "RSH-1", name: "Anna Shikongo", email: "anna@example.com", phone: null,
      total: 1470.85, paid: 294.17, opened_at: "2026-12-01T10:00:00Z", final_due_at: "2027-03-01T10:00:00Z",
      accepted_at: "2026-12-01T10:00:00Z", status: "active",
    },
    order: { shipping_method: "Hub pickup", shipping_cost: 0, vat_rate: 15, vat_amount: 191.85, address: "Hub pickup", city: "-" },
    items: [{ code: "101689.050", name: "Reversible training bib", size: "S02", qty: 1, unit_price: 1279 }],
    payments: [{ created_at: "2026-12-01T10:00:00Z", amount: 294.17, method: "card", kind: "deposit" }],
  };
  const unsigned = await buildLaybyPdf({ ...base, signature: null });
  const signed = await buildLaybyPdf({
    ...base,
    signature: { name: "Anna Shikongo", image: await testPng(), termsVersion: "1 December 2026", ip: "196.1.2.3", userAgent: "test", signedAt: "2026-12-01T10:00:00Z" },
  });
  assert.ok(signed.length > unsigned.length + 200, "signature image adds to the PDF");
  const doc = await PDFDocument.load(signed);
  assert.ok(doc.getPageCount() >= 1);
});
