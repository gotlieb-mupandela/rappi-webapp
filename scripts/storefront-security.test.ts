import "./server-only-register.cjs";
import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { POST as changeOrderStatus } from "../app/api/admin/orders/[id]/status/route";
import { POST as dpoWebhook } from "../app/api/payments/dpo/webhook/route";
import { POST as createPayment } from "../app/api/payments/dpo/create/route";
import { updateSession } from "../lib/supabase/middleware";
import { couponStatus, staffCookieValue, staffFromCookie, staffCookieMaxAge } from "../lib/opening";
import { resolveActiveDiscount } from "../lib/discount-lookup";
import { DiscountCodeError } from "../lib/discount";

// Isolated fixtures. Neither Supabase nor DPO should receive a request.
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.example.test";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "fixture";
process.env.SUPABASE_SERVICE_ROLE_KEY = "fixture";

test("admin pages fail closed without authentication settings", async () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  try {
    const res = await updateSession(new NextRequest("https://store.test/admin"));
    assert.equal(res.status, 503);
    assert.equal(res.headers.get("cache-control"), "no-store");
  } finally {
    process.env.NEXT_PUBLIC_SUPABASE_URL = url;
  }
});

test("a signed-in shopper cannot read or change an order through the admin endpoint", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    calls.push(url.pathname);
    if (url.pathname === "/auth/v1/user") return Response.json({ id: "buyer" });
    if (url.pathname === "/rest/v1/rpc/is_admin") return Response.json(false);
    throw new Error("Unexpected database call");
  });
  const req = new Request("https://store.test/api/admin/orders/example/status", {
    method: "POST",
    headers: { Authorization: "Bearer fixture" },
    body: JSON.stringify({ status: "shipped" }),
  });
  const response = await changeOrderStatus(req, { params: Promise.resolve({ id: "example" }) });
  assert.equal(response.status, 403);
  assert.deepEqual(calls, ["/auth/v1/user", "/rest/v1/rpc/is_admin"]);
});

test("payment notifications require a configured secret and a matching request", async () => {
  delete process.env.DPO_WEBHOOK_SECRET;
  const request = () => new Request("https://store.test/api/payments/dpo/webhook", { method: "POST" });
  assert.equal((await dpoWebhook(request())).status, 401);
  process.env.DPO_WEBHOOK_SECRET = "fixture";
  assert.equal((await dpoWebhook(request())).status, 401);
});

test("a changed total returns the fresh quote before creating a payment link", async (t) => {
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    calls.push(url.pathname);
    if (url.pathname === "/auth/v1/user") return Response.json({ id: "buyer" });
    if (url.pathname === "/rest/v1/rpc/consume_rate_limit") return Response.json(true);
    if (url.pathname === "/rest/v1/storefront_catalog") {
      return Response.json([{
        id: "item", name: "Shirt", code: "EXAMPLE", available: true,
        price: 245, unit_price: 245, stock_qty: 3, sizes: [{ size: "M", stock: 3 }],
      }]);
    }
    throw new Error("Unexpected database call");
  });
  const request = new Request("https://store.test/api/payments/dpo/create", {
    method: "POST",
    headers: { Authorization: "Bearer fixture", "Content-Type": "application/json" },
    body: JSON.stringify({
      name: "Buyer", email: "buyer@example.test", phone: "0810000000",
      shippingMethod: "pickup", country: "Namibia", reviewedTotal: 215.05,
      lines: [{ code: "EXAMPLE", size: "M", qty: 1, price: 187 }],
    }),
  });
  const response = await createPayment(request);
  const data = await response.json();
  assert.equal(response.status, 409);
  assert.equal(data.code, "quote_changed");
  assert.equal(data.paymentUrl, undefined);
  assert.equal(data.quote.items[0].unitPrice, 245);
  assert.equal(data.quote.total, 281.75);
  assert.deepEqual(calls, ["/auth/v1/user", "/rest/v1/rpc/consume_rate_limit", "/rest/v1/storefront_catalog"]);
});

test("opening coupons require valid dates and can only be used during their window", () => {
  const coupon = { valid_from: "2026-12-01T00:00:00Z", valid_until: "2026-12-05T00:00:00Z", redeemed_at: null };
  const start = Date.parse(coupon.valid_from);
  assert.equal(couponStatus(coupon, start - 1), "not_active");
  assert.equal(couponStatus(coupon, start), "valid");
  assert.equal(couponStatus(coupon, Date.parse(coupon.valid_until)), "expired");
  assert.equal(couponStatus({ ...coupon, redeemed_at: coupon.valid_from }, start), "used");
  assert.equal(couponStatus({ ...coupon, valid_from: "" }, start), "not_active");
  assert.equal(couponStatus({ ...coupon, valid_until: "" }, start), "not_active");
});

test("the till requires a signed, unexpired staff cookie and a configured PIN", () => {
  process.env.COUPON_TILL_PIN = "fixture";
  const cookie = staffCookieValue("Store staff", 0);
  assert.equal(staffFromCookie(cookie, 1), "Store staff");
  assert.equal(staffFromCookie(cookie, staffCookieMaxAge * 1000), null);
  assert.equal(staffFromCookie(cookie.replace("Store", "Other"), 1), null);
  assert.equal(staffFromCookie("%|100|invalid", 1), null);
  delete process.env.COUPON_TILL_PIN;
  assert.equal(staffFromCookie(cookie, 1), null);
});

test("checkout uses active server-side rates and applies the same bounds to opening coupons", async (t) => {
  let rate = 10;
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    const code = url.searchParams.get("code")?.slice(3);
    if (url.pathname === "/rest/v1/discount_codes") {
      assert.equal(url.searchParams.get("active"), "eq.true");
      return Response.json(code === "SALE" ? [{ code, rate }] : []);
    }
    assert.equal(url.pathname, "/rest/v1/opening_coupons");
    return Response.json([{ code, rate, valid_from: "2020-01-01", valid_until: "2100-01-01", redeemed_at: null }]);
  });
  await assert.rejects(resolveActiveDiscount("DISABLED"), DiscountCodeError);
  for (const code of ["SALE", "RSH-OPEN-ABCDEF"]) {
    rate = 10;
    assert.deepEqual(await resolveActiveDiscount(code), { code, rate });
    for (rate of [0, -1, 101]) await assert.rejects(resolveActiveDiscount(code), DiscountCodeError);
  }
});
