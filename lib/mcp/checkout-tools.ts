import "server-only";

import { bankDetailLines, eftBankDetails } from "@/lib/bank-details";
import { blackFridayOrderNote } from "@/lib/black-friday";
import { parseShippingMethod } from "@/lib/checkout-lines";
import {
  checkoutPaymentQuote,
  laybyDealItems,
  laybyPaymentQuote,
  resolveCheckoutCountry,
  storedDiscount,
} from "@/lib/checkout-quote";
import { alertStaff, sendEftInstructions } from "@/lib/customer-requests";
import { discountRouteError } from "@/lib/discount";
import { resolveActiveDiscount } from "@/lib/discount-lookup";
import { createToken, dpoPaymentUrl, formatDpoNetworkError, requestSiteUrl, splitName } from "@/lib/dpo";
import { cartDescription, CartResolveError, resolveCheckoutLines } from "@/lib/dpo-cart";
import { dealLines, type DpoPaymentPayload } from "@/lib/dpo-payload";
import { LAYBY, laybyBalance, laybyEligible, laybyPlan, laybyState, laybySuggested, money } from "@/lib/layby";
import { startLaybyCardPayment } from "@/lib/layby-card-payment";
import { consumeRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchUserCart } from "./account-tools";
import { signDocumentLink } from "./oauth";
import {
  confirmed,
  formatNad,
  isToolResult,
  newCompanyRef,
  PHONE_RE,
  requireUser,
  siteBase,
  textStr,
  toolError,
  toolJson,
} from "./tool-helpers";
import type { McpToolDefinition, McpToolResult } from "./types";

const SHIPPING_ENUM = ["standard", "express", "pickup"];

/** Prices the signed-in user's own cart exactly like the website checkout. */
async function priceMyCart(userId: string, base: string, args: Record<string, unknown>) {
  const shippingMethod = parseShippingMethod(args.shipping_method ?? "standard");
  if (!shippingMethod) return toolError("Invalid shipping_method. Choose standard, express, or pickup.");
  const vatCountry = resolveCheckoutCountry(args.country ?? "Namibia", shippingMethod);
  if (!vatCountry) return toolError("We can't deliver to that country from the website. Ask staff on WhatsApp (contact_human).");

  const cart = await fetchUserCart(userId, base);
  if (!cart.items.length) return toolError(`Your cart is empty. Add items with add_to_cart first. Shop: ${base}/shop`);

  try {
    const [discount, lines] = await Promise.all([
      args.discount_code ? resolveActiveDiscount(args.discount_code) : Promise.resolve(null),
      resolveCheckoutLines(cart.items.map((it) => ({ code: it.code, size: it.size, qty: it.qty }))),
    ]);
    const quote = checkoutPaymentQuote(lines, shippingMethod, vatCountry.name, undefined, discount);
    return { shippingMethod, country: vatCountry.name, lines, quote };
  } catch (err) {
    const dErr = discountRouteError(err);
    if (dErr) return toolError(dErr.error);
    if (err instanceof CartResolveError) {
      return toolError(`${err.message} Remove or change that item (remove_from_cart / update_cart_item), then quote again.`);
    }
    return toolError(err instanceof Error ? err.message : "Could not price your cart.");
  }
}

type SavedAddress = { full_name: string; line1: string; city: string; country: string };

async function loadAddress(userId: string, addressId: string): Promise<SavedAddress | null> {
  const db = createAdminClient();
  const q = db.from("addresses").select("full_name, line1, city, country").eq("user_id", userId);
  const { data } = addressId
    ? await q.eq("id", addressId).maybeSingle()
    : await q.order("is_default", { ascending: false }).order("created_at", { ascending: false }).limit(1).maybeSingle();
  return data ?? null;
}

async function laybyRows(userId: string) {
  const { data, error } = await createAdminClient()
    .from("laybys")
    .select("id, order_id, status, total, paid, opened_at, final_due_at, last_payment_at")
    .eq("user_id", userId)
    .order("opened_at", { ascending: false })
    .limit(20);
  if (error) throw new Error(error.message);
  return data ?? [];
}

function docLink(base: string, kind: "invoice" | "layby", id: string, userId: string) {
  const token = signDocumentLink({ k: kind, id, u: userId, exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 });
  return `${base}/api/mcp/documents/${encodeURIComponent(token)}`;
}

export const CHECKOUT_TOOLS: McpToolDefinition[] = [
  {
    name: "quote_my_cart",
    title: "Price my cart for checkout",
    description:
      "Price the signed-in user's own cart exactly as checkout will: live prices, stock, shipping, discount/promo code, VAT and total in NAD, plus layby eligibility. Call this before checkout_my_cart and show the total to the user; pass that total as expected_total.",
    scope: "user",
    risk: "read",
    category: "orders",
    sampleArgs: { shipping_method: "standard", discount_code: "" },
    annotations: { title: "Price my cart", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        shipping_method: { type: "string", enum: SHIPPING_ENUM, description: "standard, express or pickup (default standard)." },
        country: { type: "string", description: "Delivery country for VAT (default Namibia)." },
        discount_code: { type: "string", description: "Optional promo or discount code to apply." },
      },
    },
    async handler(args, ctx) {
      const user = requireUser(ctx);
      if (isToolResult(user)) return user;
      const base = siteBase(ctx.origin);
      const priced = await priceMyCart(user.id, base, args);
      if (isToolResult(priced)) return priced;
      const { quote, lines, shippingMethod, country } = priced;

      const lq = laybyPaymentQuote(lines, shippingMethod, country);
      const plan = laybyPlan(lq.total);
      const blockedBy = laybyDealItems(lines);
      const laybyOk = laybyEligible({ merchandise: lq.subtotal, currency: lq.currency }) && !blockedBy.length;
      const [address, eft] = [await loadAddress(user.id, ""), Boolean(eftBankDetails())];

      const text = [
        `Your cart (${shippingMethod}, ${country}):`,
        ...quote.items.map((it) => `- ${it.code} (${it.size}) × ${it.qty}: ${formatNad(it.lineTotal)}`),
        `Subtotal: ${formatNad(quote.subtotal)}`,
        quote.discount ? `Discount ${quote.discount.code} (${quote.discount.rate}%): -${formatNad(quote.discount.amount)}` : null,
        quote.blackFriday?.discountTotal ? `Promotion: -${formatNad(quote.blackFriday.discountTotal)}` : null,
        `Shipping: ${formatNad(quote.shipping)}`,
        `VAT: ${formatNad(quote.vat.amount)}`,
        `Total: ${formatNad(quote.total)}`,
        laybyOk ? `Layby: ${formatNad(plan.deposit)} deposit, then about ${formatNad(plan.monthly)}/month for ${LAYBY.TERM_MONTHS} months.` : null,
        `Payment options: card${eft ? ", EFT" : ""}${laybyOk ? ", layby (on the website)" : ""}.`,
        address ? `Saved address: ${address.full_name}, ${address.line1}, ${address.city}, ${address.country}.` : "No saved address yet.",
      ]
        .filter(Boolean)
        .join("\n");
      return toolJson(text, {
        ...quote,
        shippingMethod,
        country,
        expectedTotal: quote.total,
        paymentMethods: ["card", ...(eft ? ["eft"] : [])],
        defaultAddress: address,
        layby: { eligible: laybyOk, blockedBy, deposit: plan.deposit, monthly: plan.monthly, total: lq.total, finalDue: plan.finalDue.toISOString() },
      });
    },
  },

  {
    name: "checkout_my_cart",
    title: "Place my order (card or EFT)",
    description:
      "Place an order for the signed-in user's cart. ALWAYS show the quote_my_cart total and delivery details to the user and get a clear yes first, then call with confirm=true and expected_total. payment_method 'card' returns a secure DPO Pay link (the order is created when the card payment succeeds). 'eft' returns RAPPI's FNB banking details and a payment reference (the order is confirmed when staff see the payment).",
    scope: "user",
    risk: "write",
    category: "orders",
    sampleArgs: { payment_method: "card", shipping_method: "standard", expected_total: 1000, phone: "+264 81 000 0000", confirm: true },
    annotations: { title: "Place my order", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    inputSchema: {
      type: "object",
      required: ["payment_method", "expected_total", "confirm"],
      additionalProperties: false,
      properties: {
        payment_method: { type: "string", enum: ["card", "eft"], description: "card (DPO Pay link) or eft (bank transfer)." },
        expected_total: { type: "number", description: "The total from quote_my_cart that the user agreed to." },
        confirm: { type: "boolean", description: "Must be true, only after the user said yes to the total and details." },
        shipping_method: { type: "string", enum: SHIPPING_ENUM, description: "standard, express or pickup (default standard)." },
        discount_code: { type: "string", description: "Promo code used in quote_my_cart, if any." },
        address_id: { type: "string", description: "Saved address id (list_my_addresses). Omit to use the default address." },
        full_name: { type: "string", description: "Recipient name (overrides the saved address)." },
        address: { type: "string", description: "Street address (overrides the saved address)." },
        city: { type: "string", description: "City or town (overrides the saved address)." },
        country: { type: "string", description: "Country (default Namibia)." },
        phone: { type: "string", description: "Cell number for the courier. Defaults to the saved phone." },
        notes: { type: "string", description: "Delivery notes." },
      },
    },
    async handler(args, ctx) {
      const user = requireUser(ctx);
      if (isToolResult(user)) return user;
      if (!confirmed(args)) return toolError("Show the total to the user and get a clear yes, then call again with confirm=true.");
      const method = args.payment_method === "eft" ? "eft" : args.payment_method === "card" ? "card" : null;
      if (!method) return toolError("payment_method must be card or eft.");
      const bank = eftBankDetails();
      if (method === "eft" && !bank) return toolError("EFT is not available yet. Pay by card instead, or contact staff (contact_human).");

      const allowed = await consumeRateLimit(`mcp-checkout:${user.id}`, 10).catch(() => false);
      if (!allowed) return toolError("Too many checkout attempts. Try again later.");

      const base = siteBase(ctx.origin);
      const db = createAdminClient();
      const [saved, { data: profile }, { data: settings }] = await Promise.all([
        loadAddress(user.id, textStr(args.address_id, 60)),
        db.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
        db.from("customer_settings").select("phone").eq("user_id", user.id).maybeSingle(),
      ]);
      if (args.address_id && !saved) return toolError("That saved address was not found. Use list_my_addresses.");

      const priced = await priceMyCart(user.id, base, { ...args, country: textStr(args.country, 60) || saved?.country || "Namibia" });
      if (isToolResult(priced)) return priced;
      const { quote, lines, shippingMethod, country } = priced;

      if (Number(args.expected_total) !== quote.total) {
        return toolJson(
          `The total changed to ${formatNad(quote.total)} (you confirmed ${formatNad(Number(args.expected_total) || 0)}). Show the new total to the user and confirm again.`,
          { error: "quote_changed", quote },
          true,
        );
      }

      const pickup = shippingMethod === "pickup";
      const name = textStr(args.full_name, 120) || saved?.full_name || profile?.full_name || "";
      const address = textStr(args.address, 240) || saved?.line1 || (pickup ? "Hub pickup" : "");
      const city = textStr(args.city, 80) || saved?.city || (pickup ? "—" : "");
      const phone = textStr(args.phone, 30) || settings?.phone || "";
      if (!name) return toolError("Ask the user for the recipient's full name.");
      if (!address || !city) return toolError("Ask the user for a delivery address and city, or save one with save_address.");
      if (!PHONE_RE.test(phone)) return toolError("Ask the user for a valid cell phone number for delivery.");

      const companyRef = newCompanyRef();
      const payload: DpoPaymentPayload = {
        userId: user.id,
        email: user.email,
        name,
        phone,
        address,
        city,
        country,
        shippingMethod,
        shippingCost: quote.shipping,
        vatRate: quote.vat.rate,
        vatAmount: quote.vat.amount,
        ...storedDiscount(quote),
        notes: [textStr(args.notes, 1000), blackFridayOrderNote(dealLines(lines)), `Placed via AI assistant (${ctx.clientName})${method === "eft" ? " · EFT" : ""}`]
          .filter(Boolean)
          .join("\n\n"),
        lines,
      };

      if (method === "eft") {
        const { data: payment, error } = await db
          .from("payments")
          .insert({
            provider: "eft",
            company_ref: companyRef,
            product_code: lines[0]?.code ?? "CART",
            amount: quote.total,
            currency: quote.currency,
            status: "pending",
            customer_email: user.email,
            customer_name: name,
            user_id: user.id,
            payload,
          })
          .select("id")
          .single();
        if (error || !payment) return toolError("Could not save your order. Try again or pay by card.");

        await db.from("cart_items").delete().eq("user_id", user.id);
        const emailed = await sendEftInstructions({ to: user.email, name, reference: companyRef, amount: quote.total, what: "order" });
        await alertStaff(`New EFT order awaiting payment · ${companyRef}`, [
          `${name} (${user.email}, ${phone}) chose EFT for ${formatNad(quote.total)}.`,
          ...lines.map((l) => `${l.code} ${l.size} × ${l.qty}`),
          `When the money reflects in FNB, click Mark paid in /admin/requests.`,
        ]);
        return toolJson(
          [
            `Order reserved for EFT. Please pay ${formatNad(quote.total)}:`,
            ...bankDetailLines(bank!, companyRef),
            `Use ${companyRef} as the reference. We confirm the order and email the invoice once the payment reflects.`,
            emailed ? `These details were also emailed to ${user.email}.` : null,
            "After paying, the user can send proof with submit_payment_proof.",
          ]
            .filter(Boolean)
            .join("\n"),
          { ok: true, paymentMethod: "eft", reference: companyRef, amountNad: quote.total, bank, paymentId: payment.id, quote },
        );
      }

      const { firstName, lastName } = splitName(name);
      let created;
      try {
        created = await createToken({
          companyRef,
          amount: quote.total,
          currency: quote.currency,
          description: cartDescription(lines, companyRef),
          customer: { firstName, lastName, email: user.email, phone, address, city, country },
          siteUrl: requestSiteUrl(),
        });
      } catch (err) {
        return toolError(formatDpoNetworkError(err));
      }
      if (created.result !== "000" || !created.transToken) {
        return toolError(created.explanation?.trim() || "Could not start the card payment. Try again or choose EFT.");
      }
      const { error } = await db.from("payments").insert({
        provider: "dpo",
        company_ref: companyRef,
        trans_token: created.transToken,
        trans_ref: created.transRef,
        product_code: lines[0]?.code ?? "CART",
        amount: quote.total,
        currency: quote.currency,
        status: "pending",
        customer_email: user.email,
        customer_name: name,
        user_id: user.id,
        payload,
      });
      if (error) return toolError("Could not record the payment. Try again.");

      const paymentUrl = dpoPaymentUrl(created.transToken);
      return toolJson(
        `Your order is ready to pay: ${formatNad(quote.total)}.\nPay securely by card here: ${paymentUrl}\nReference ${companyRef}. The order is created and your invoice emailed as soon as the payment succeeds. Your cart stays saved until then.`,
        { ok: true, paymentMethod: "card", paymentUrl, reference: companyRef, amountNad: quote.total, quote },
      );
    },
  },

  {
    name: "get_eft_payment_details",
    title: "Get EFT banking details",
    description:
      "Get RAPPI's FNB banking details and the exact payment reference and amount for one of the signed-in user's pending EFT orders (reference RSH-...) or laybys (LB...). Without a reference, returns the bank details only.",
    scope: "user",
    risk: "read",
    category: "orders",
    sampleArgs: { reference: "RSH-ABC123" },
    annotations: { title: "EFT details", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: { reference: { type: "string", description: "EFT order reference (RSH-...), order id, or layby id." } },
    },
    async handler(args, ctx) {
      const user = requireUser(ctx);
      if (isToolResult(user)) return user;
      const bank = eftBankDetails();
      if (!bank) return toolError("EFT banking details are not available yet. Contact staff (contact_human) or pay by card.");
      const ref = textStr(args.reference, 60).toUpperCase();
      if (!ref) return toolJson(bankDetailLines(bank, "your order number").join("\n"), { bank });

      const db = createAdminClient();
      const [{ data: payment }, { data: layby }] = await Promise.all([
        db.from("payments").select("company_ref, amount, status, order_id").eq("user_id", user.id).eq("company_ref", ref).maybeSingle(),
        db.from("laybys").select("id, total, paid, status").eq("user_id", user.id).eq("id", ref).maybeSingle(),
      ]);
      if (layby) {
        if (layby.status !== "active") return toolError(`Layby ${layby.id} is ${layby.status}; nothing is due.`);
        const due = money(laybyBalance(layby));
        return toolJson([`Layby ${layby.id}: balance ${formatNad(due)}. Pay any amount from the minimum instalment.`, ...bankDetailLines(bank, layby.id)].join("\n"), {
          bank,
          reference: layby.id,
          balanceNad: due,
        });
      }
      if (payment) {
        if (payment.status !== "pending") return toolError(`Payment ${payment.company_ref} is ${payment.status}${payment.order_id ? ` (order ${payment.order_id})` : ""}.`);
        return toolJson([`Amount due: ${formatNad(Number(payment.amount))}`, ...bankDetailLines(bank, payment.company_ref)].join("\n"), {
          bank,
          reference: payment.company_ref,
          amountNad: Number(payment.amount),
        });
      }
      return toolError(`No pending EFT order or layby ${ref} on your account.`);
    },
  },

  {
    name: "start_layby",
    title: "Plan a layby for my cart",
    description:
      "Show the layby plan for the signed-in user's cart: 20% deposit, monthly schedule and final date, and whether it qualifies. Laybys must be signed on the website (legal agreement), so this returns the checkout link where the user signs and pays the deposit.",
    scope: "user",
    risk: "read",
    category: "orders",
    sampleArgs: { shipping_method: "pickup" },
    annotations: { title: "Plan a layby", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        shipping_method: { type: "string", enum: SHIPPING_ENUM, description: "standard, express or pickup (default standard)." },
        country: { type: "string", description: "Must be Namibia for layby." },
      },
    },
    async handler(args, ctx) {
      const user = requireUser(ctx);
      if (isToolResult(user)) return user;
      const base = siteBase(ctx.origin);
      const priced = await priceMyCart(user.id, base, args);
      if (isToolResult(priced)) return priced;
      const lq = laybyPaymentQuote(priced.lines, priced.shippingMethod, priced.country);
      const blockedBy = laybyDealItems(priced.lines);
      if (blockedBy.length) return toolError(`Layby isn't available for sale items: ${blockedBy.slice(0, 5).join(", ")}. Remove them or pay in full.`);
      if (!laybyEligible({ merchandise: lq.subtotal, currency: lq.currency })) {
        return toolError(`Layby needs at least ${formatNad(LAYBY.MIN_ORDER)} of goods, paid in Namibian dollars. Your goods total is ${formatNad(lq.subtotal)}.`);
      }
      const plan = laybyPlan(lq.total);
      const schedule = plan.dates.map((d, i) => ({
        due: d.toISOString().slice(0, 10),
        amountNad: i === LAYBY.TERM_MONTHS - 1 ? money(plan.balance - plan.monthly * (LAYBY.TERM_MONTHS - 1)) : plan.monthly,
      }));
      const checkoutUrl = `${base}/checkout`;
      return toolJson(
        [
          `Layby plan (total ${formatNad(lq.total)}):`,
          `Deposit today: ${formatNad(plan.deposit)} (20%)`,
          ...schedule.map((s) => `${s.due}: ${formatNad(s.amountNad)}`),
          `Final date: ${plan.finalDue.toISOString().slice(0, 10)}. Free cancellation within ${LAYBY.FREE_CANCEL_DAYS} days.`,
          `To open it, sign the layby agreement and pay the deposit at ${checkoutUrl} (choose Layby). Terms: ${base}/layby-terms`,
        ].join("\n"),
        { eligible: true, totalNad: lq.total, depositNad: plan.deposit, balanceNad: plan.balance, schedule, finalDue: plan.finalDue.toISOString(), checkoutUrl },
      );
    },
  },

  {
    name: "get_my_laybys",
    title: "View my laybys",
    description:
      "List the signed-in user's laybys with total, paid, balance, next suggested payment, final date, status, and a 24-hour link to the layby statement PDF.",
    scope: "user",
    risk: "read",
    category: "orders",
    sampleArgs: {},
    annotations: { title: "My laybys", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    async handler(_args, ctx) {
      const user = requireUser(ctx);
      if (isToolResult(user)) return user;
      const base = siteBase(ctx.origin);
      const rows = await laybyRows(user.id);
      if (!rows.length) return toolJson("You have no laybys.", { laybys: [] });
      const laybys = rows.map((l) => {
        const balance = money(laybyBalance(l));
        return {
          id: l.id,
          orderId: l.order_id,
          status: l.status,
          state: laybyState(l),
          totalNad: Number(l.total),
          paidNad: Number(l.paid),
          balanceNad: balance,
          suggestedPaymentNad: l.status === "active" ? laybySuggested(l) : 0,
          finalDue: l.final_due_at.slice(0, 10),
          statementUrl: docLink(base, "layby", l.id, user.id),
          pageUrl: `${base}/account/laybys/${l.id}`,
        };
      });
      const text = laybys
        .map(
          (l) =>
            `- ${l.id}: ${l.state} · paid ${formatNad(l.paidNad)} of ${formatNad(l.totalNad)} · balance ${formatNad(l.balanceNad)}${
              l.status === "active" ? ` · suggested next payment ${formatNad(l.suggestedPaymentNad)} · final date ${l.finalDue}` : ""
            }`,
        )
        .join("\n");
      return toolJson(`Your laybys:\n${text}`, { laybys });
    },
  },

  {
    name: "pay_layby",
    title: "Pay towards my layby",
    description:
      "Start a card payment (DPO Pay link) towards one of the signed-in user's active laybys. Confirm the amount with the user first and pass confirm=true. For EFT, use get_eft_payment_details with the layby id instead.",
    scope: "user",
    risk: "write",
    category: "orders",
    sampleArgs: { layby_id: "LB123", amount: 500, confirm: true },
    annotations: { title: "Pay my layby", readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    inputSchema: {
      type: "object",
      required: ["layby_id", "amount", "confirm"],
      additionalProperties: false,
      properties: {
        layby_id: { type: "string", description: "Layby id from get_my_laybys." },
        amount: { type: "number", description: "Amount in NAD (from the minimum instalment up to the balance)." },
        confirm: { type: "boolean", description: "Must be true, after the user agreed to the amount." },
      },
    },
    async handler(args, ctx): Promise<McpToolResult> {
      const user = requireUser(ctx);
      if (isToolResult(user)) return user;
      if (!confirmed(args)) return toolError("Confirm the amount with the user, then call again with confirm=true.");
      const allowed = await consumeRateLimit(`layby-pay:${user.id}`, 10).catch(() => false);
      if (!allowed) return toolError("Too many payment attempts. Try again later.");
      const result = await startLaybyCardPayment(textStr(args.layby_id, 40), user.id, args.amount);
      if (!result.ok) return toolError(result.error);
      return toolJson(
        `Pay ${formatNad(result.amount)} towards your layby here: ${result.paymentUrl}\nBalance after this payment: ${formatNad(result.balanceAfter)}.`,
        { ...result },
      );
    },
  },

  {
    name: "get_invoice",
    title: "Get my invoice PDF",
    description: "Get a 24-hour download link for the tax invoice PDF of one of the signed-in user's orders (includes RAPPI's banking details).",
    scope: "user",
    risk: "read",
    category: "orders",
    sampleArgs: { order_id: "RSH12345678" },
    annotations: { title: "Get invoice", readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    inputSchema: {
      type: "object",
      required: ["order_id"],
      additionalProperties: false,
      properties: { order_id: { type: "string", description: "Order id from get_my_orders." } },
    },
    async handler(args, ctx) {
      const user = requireUser(ctx);
      if (isToolResult(user)) return user;
      const id = textStr(args.order_id, 40).toUpperCase();
      const { data: order } = await createAdminClient().from("orders").select("id, user_id, total, status").eq("id", id).maybeSingle();
      if (!order || order.user_id !== user.id) return toolError(`Order ${id} was not found on your account.`);
      const url = docLink(siteBase(ctx.origin), "invoice", order.id, user.id);
      return toolJson(`Invoice for ${order.id} (${formatNad(Number(order.total))}): ${url}\nThe link works for 24 hours.`, {
        orderId: order.id,
        invoiceUrl: url,
        expiresInHours: 24,
      });
    },
  },
];
