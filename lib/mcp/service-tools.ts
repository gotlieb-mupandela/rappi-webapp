import "server-only";

import { alertStaff } from "@/lib/customer-requests";
import { notifyOrder } from "@/lib/order-notify";
import { syncOrderSoon } from "@/lib/odoo-sync-soon";
import { consumeRateLimit } from "@/lib/rate-limit";
import { contactEmail, whatsappUrl } from "@/lib/site-contact";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  confirmed,
  formatNad,
  isToolResult,
  PHONE_RE,
  requireUser,
  siteBase,
  textStr,
  toolError,
  toolJson,
} from "./tool-helpers";
import type { McpToolDefinition } from "./types";

/** Change-of-mind returns: 14 days from delivery or collection (Returns policy clause 2). */
const RETURN_DAYS = 14;
const CANCELLABLE_STATUSES = ["reserved", "preparing"] as const;
const CANCELLABLE = new Set<string>(CANCELLABLE_STATUSES);
const PROOF_TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const MAX_PROOF_BYTES = 5 * 1024 * 1024;

const writeAnnotations = (title: string, destructive = false) => ({
  title,
  readOnlyHint: false,
  destructiveHint: destructive,
  idempotentHint: false,
  openWorldHint: false,
});
const readAnnotations = (title: string) => ({
  title,
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
});

export const SERVICE_TOOLS: McpToolDefinition[] = [
  {
    name: "cancel_order",
    title: "Cancel my order",
    description:
      "Cancel one of the signed-in user's orders that has not shipped yet (status reserved or preparing), or a pending EFT order (reference RSH-...) that has not been paid. Paid orders are refunded by staff to the original payment method. Confirm with the user first and pass confirm=true. Laybys use contact_human (cancellation fees may apply).",
    scope: "user",
    risk: "write",
    category: "orders",
    sampleArgs: { order_id: "RSH12345678", reason: "Ordered the wrong size", confirm: true },
    annotations: writeAnnotations("Cancel my order", true),
    inputSchema: {
      type: "object",
      required: ["order_id", "confirm"],
      additionalProperties: false,
      properties: {
        order_id: { type: "string", description: "Order id (RSH...) or pending EFT reference (RSH-...)." },
        reason: { type: "string", description: "Why the user is cancelling." },
        confirm: { type: "boolean", description: "Must be true, after the user confirmed they want to cancel." },
      },
    },
    async handler(args, ctx) {
      const user = requireUser(ctx);
      if (isToolResult(user)) return user;
      if (!confirmed(args)) return toolError("Ask the user to confirm the cancellation, then call again with confirm=true.");
      const id = textStr(args.order_id, 40).toUpperCase();
      const reason = textStr(args.reason, 500);
      const db = createAdminClient();

      // A pending EFT checkout has no order yet: cancel the payment request.
      if (id.startsWith("RSH-")) {
        const { data: pay } = await db
          .from("payments")
          .update({ status: "cancelled" })
          .eq("company_ref", id)
          .eq("user_id", user.id)
          .eq("provider", "eft")
          .eq("status", "pending")
          .select("company_ref, amount")
          .maybeSingle();
        if (!pay) return toolError(`No unpaid EFT order ${id} on your account. If you already paid, use contact_human.`);
        await alertStaff(`EFT order cancelled by customer · ${id}`, [`${user.email} cancelled before paying.`, reason ? `Reason: ${reason}` : ""].filter(Boolean));
        return toolJson(`EFT order ${id} is cancelled. Nothing was charged.`, { ok: true, reference: id, status: "cancelled" });
      }

      const { data: order } = await db.from("orders").select("id, user_id, status, total, email").eq("id", id).maybeSingle();
      if (!order || order.user_id !== user.id) return toolError(`Order ${id} was not found on your account.`);
      if (order.status === "cancelled") return toolJson(`Order ${id} is already cancelled.`, { ok: true, orderId: id, status: "cancelled" });
      if (order.status === "layby") return toolError("This is a layby. Layby cancellations may carry a fee, so staff handle them. Use contact_human.");
      if (!CANCELLABLE.has(order.status)) {
        return toolError(`Order ${id} is already ${order.status}, so it can't be cancelled. Use request_return once it arrives.`);
      }

      // Conditional update: only cancels if it has not moved on since we read it.
      const { data: cancelled } = await db
        .from("orders")
        .update({ status: "cancelled" })
        .eq("id", id)
        .eq("user_id", user.id)
        .in("status", [...CANCELLABLE_STATUSES])
        .select("id, total")
        .maybeSingle();
      if (!cancelled) return toolError(`Order ${id} just changed status and can no longer be cancelled here. Use contact_human.`);

      syncOrderSoon(id);
      await notifyOrder(id, "cancelled").catch((err) => console.error("cancel email", err));
      const { data: pay } = await db.from("payments").select("provider, company_ref").eq("order_id", id).eq("status", "paid").limit(1).maybeSingle();
      const refundVia = pay?.provider === "eft" ? "EFT back to the customer's bank account" : "DPO back to the card";
      await alertStaff(`Order cancelled by customer · ${id}`, [
        `${user.email} cancelled ${id} (${formatNad(Number(order.total))}) via the AI assistant.`,
        reason ? `Reason: ${reason}` : "",
        `Action: refund ${formatNad(Number(order.total))} via ${refundVia}${pay?.company_ref ? ` (ref ${pay.company_ref})` : ""}, and put any picked stock back.`,
      ].filter(Boolean));
      return toolJson(
        `Order ${id} is cancelled. Your refund of ${formatNad(Number(order.total))} goes back to your original payment method, usually within 14 working days. A confirmation email is on its way.`,
        { ok: true, orderId: id, status: "cancelled", refundNad: Number(order.total) },
      );
    },
  },

  {
    name: "request_return",
    title: "Request a return or exchange",
    description:
      "Request a return, size exchange, or faulty-item claim for items in one of the signed-in user's delivered (or shipped) orders. Change-of-mind returns and exchanges: within 14 days of delivery, unused with tags. Faulty items: no time limit. Confirm the items with the user first and pass confirm=true. Staff reply with next steps.",
    scope: "user",
    risk: "write",
    category: "orders",
    sampleArgs: { order_id: "RSH12345678", kind: "exchange", items: [{ code: "SKU", size: "M", qty: 1, exchange_size: "L" }], reason: "Too small", confirm: true },
    annotations: writeAnnotations("Request a return"),
    inputSchema: {
      type: "object",
      required: ["order_id", "kind", "items", "reason", "confirm"],
      additionalProperties: false,
      properties: {
        order_id: { type: "string", description: "Order id from get_my_orders." },
        kind: { type: "string", enum: ["return", "exchange", "faulty"], description: "return (credit/refund), exchange (other size), faulty (defect claim)." },
        items: {
          type: "array",
          minItems: 1,
          maxItems: 30,
          items: {
            type: "object",
            required: ["code", "qty"],
            additionalProperties: false,
            properties: {
              code: { type: "string" },
              size: { type: "string" },
              qty: { type: "integer", minimum: 1, maximum: 99 },
              exchange_size: { type: "string", description: "For exchanges: the size wanted instead." },
            },
          },
        },
        reason: { type: "string", description: "What is wrong, in the user's words." },
        confirm: { type: "boolean", description: "Must be true, after the user confirmed the items." },
      },
    },
    async handler(args, ctx) {
      const user = requireUser(ctx);
      if (isToolResult(user)) return user;
      if (!confirmed(args)) return toolError("Confirm the items and reason with the user, then call again with confirm=true.");
      const id = textStr(args.order_id, 40).toUpperCase();
      const kind = String(args.kind);
      if (!["return", "exchange", "faulty"].includes(kind)) return toolError("kind must be return, exchange or faulty.");
      const reason = textStr(args.reason, 1000);
      if (!reason) return toolError("Ask the user why they want to return the item.");

      const allowed = await consumeRateLimit(`mcp-return:${user.id}`, 10).catch(() => false);
      if (!allowed) return toolError("Too many requests. Try again later.");

      const db = createAdminClient();
      const { data: order } = await db
        .from("orders")
        .select("id, user_id, status, updated_at, created_at, order_items(code, size, qty)")
        .eq("id", id)
        .maybeSingle();
      if (!order || order.user_id !== user.id) return toolError(`Order ${id} was not found on your account.`);
      if (!["delivered", "shipped"].includes(order.status)) {
        return toolError(
          CANCELLABLE.has(order.status)
            ? `Order ${id} hasn't shipped yet. You can cancel it instead with cancel_order.`
            : `Order ${id} is ${order.status}, so a return can't be requested.`,
        );
      }
      if (kind !== "faulty" && order.status === "delivered") {
        const days = (Date.now() - new Date(order.updated_at).getTime()) / 86_400_000;
        if (days > RETURN_DAYS) {
          return toolError(`The ${RETURN_DAYS}-day change-of-mind period for ${id} has passed. Faulty items can still be claimed (kind=faulty).`);
        }
      }

      const ordered = order.order_items ?? [];
      const items: Array<{ code: string; size: string; qty: number; exchange_size?: string }> = [];
      for (const raw of (Array.isArray(args.items) ? args.items : []) as Array<Record<string, unknown>>) {
        const code = textStr(raw.code, 60);
        const size = textStr(raw.size, 20);
        const qty = Math.floor(Number(raw.qty) || 0);
        const match = ordered.find((o) => o.code.toLowerCase() === code.toLowerCase() && (!size || o.size.toLowerCase() === size.toLowerCase()));
        if (!match) return toolError(`${code}${size ? ` size ${size}` : ""} is not in order ${id}.`);
        if (qty < 1 || qty > match.qty) return toolError(`You can return 1 to ${match.qty} of ${match.code} size ${match.size}.`);
        const exchangeSize = textStr(raw.exchange_size, 20);
        if (kind === "exchange" && !exchangeSize) return toolError(`Which size does the user want instead of ${match.code} size ${match.size}?`);
        items.push({ code: match.code, size: match.size, qty, ...(exchangeSize ? { exchange_size: exchangeSize } : {}) });
      }

      const { data: row, error } = await db
        .from("return_requests")
        .insert({ order_id: id, user_id: user.id, kind, items, reason })
        .select("id")
        .single();
      if (error || !row) return toolError("Could not save the request. Try again or use contact_human.");

      await alertStaff(`${kind === "faulty" ? "Faulty item claim" : kind === "exchange" ? "Exchange request" : "Return request"} · ${row.id} · ${id}`, [
        `${user.email} via the AI assistant.`,
        ...items.map((it) => `${it.code} size ${it.size} × ${it.qty}${it.exchange_size ? ` → size ${it.exchange_size}` : ""}`),
        `Reason: ${reason}`,
      ]);
      return toolJson(
        [
          `Request ${row.id} is logged for order ${id}. Staff will reply by email with how to send the item back.`,
          "Please keep items unused with tags on. For change of mind you pay the return courier; faulty or wrong items are on us.",
          `Policy: ${siteBase(ctx.origin)}/returns`,
        ].join("\n"),
        { ok: true, requestId: row.id, orderId: id, kind, items, status: "requested" },
      );
    },
  },

  {
    name: "get_my_returns",
    title: "View my return requests",
    description: "List the signed-in user's return, exchange and faulty-item requests with their status and staff notes.",
    scope: "user",
    risk: "read",
    category: "orders",
    sampleArgs: {},
    annotations: readAnnotations("My returns"),
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    async handler(_args, ctx) {
      const user = requireUser(ctx);
      if (isToolResult(user)) return user;
      const { data, error } = await createAdminClient()
        .from("return_requests")
        .select("id, order_id, kind, items, reason, status, staff_note, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(25);
      if (error) return toolError("Could not load your requests.");
      if (!data?.length) return toolJson("You have no return or exchange requests.", { requests: [] });
      const text = data
        .map((r) => `- ${r.id} (${r.kind}, order ${r.order_id}, ${r.created_at.slice(0, 10)}): ${r.status}${r.staff_note ? ` · ${r.staff_note}` : ""}`)
        .join("\n");
      return toolJson(`Your requests:\n${text}`, { requests: data });
    },
  },

  {
    name: "submit_payment_proof",
    title: "Send proof of EFT payment",
    description:
      "Send proof of an EFT payment for one of the signed-in user's pending EFT orders (RSH-...), orders, or laybys (LB...). Attach the bank's proof as base64 (PDF, JPG, PNG or WebP, max 5 MB) and/or give the bank's transaction reference. Staff check it against the FNB account.",
    scope: "user",
    risk: "write",
    category: "orders",
    sampleArgs: { reference: "RSH-ABC123", amount: 1200, bank_reference: "FNB 123456" },
    annotations: writeAnnotations("Send proof of payment"),
    inputSchema: {
      type: "object",
      required: ["reference"],
      additionalProperties: false,
      properties: {
        reference: { type: "string", description: "The payment reference used (RSH-..., order id, or layby id)." },
        amount: { type: "number", description: "Amount paid in NAD." },
        bank_reference: { type: "string", description: "Transaction reference from the bank, if shown." },
        file_base64: { type: "string", description: "Proof of payment file, base64 encoded (no data: prefix needed)." },
        file_name: { type: "string", description: "File name, e.g. proof.pdf." },
        mime_type: { type: "string", enum: Object.keys(PROOF_TYPES), description: "File type." },
      },
    },
    async handler(args, ctx) {
      const user = requireUser(ctx);
      if (isToolResult(user)) return user;
      const reference = textStr(args.reference, 60).toUpperCase();
      const bankReference = textStr(args.bank_reference, 120);
      const amount = args.amount === undefined ? null : Math.round(Number(args.amount) * 100) / 100;
      if (amount !== null && !(amount > 0)) return toolError("amount must be a positive number.");
      const rawFile = textStr(args.file_base64, 8_000_000).replace(/^data:[^,]*,/, "");
      if (!rawFile && !bankReference) return toolError("Attach the proof file or give the bank's transaction reference.");

      const allowed = await consumeRateLimit(`mcp-proof:${user.id}`, 10).catch(() => false);
      if (!allowed) return toolError("Too many uploads. Try again later.");

      const db = createAdminClient();
      const [{ data: pay }, { data: order }, { data: layby }] = await Promise.all([
        db.from("payments").select("id, company_ref, amount, status").eq("user_id", user.id).eq("company_ref", reference).maybeSingle(),
        db.from("orders").select("id").eq("user_id", user.id).eq("id", reference).maybeSingle(),
        db.from("laybys").select("id").eq("user_id", user.id).eq("id", reference).maybeSingle(),
      ]);
      if (!pay && !order && !layby) return toolError(`No order, EFT reference or layby ${reference} on your account.`);

      let filePath: string | null = null;
      let fileName: string | null = null;
      if (rawFile) {
        const mime = String(args.mime_type ?? "");
        const ext = PROOF_TYPES[mime];
        if (!ext) return toolError("mime_type must be application/pdf, image/jpeg, image/png or image/webp.");
        const bytes = Buffer.from(rawFile, "base64");
        if (!bytes.length || bytes.length > MAX_PROOF_BYTES) return toolError("The file must be between 1 byte and 5 MB.");
        fileName = textStr(args.file_name, 120).replace(/[^\w.\- ]/g, "") || `proof.${ext}`;
        filePath = `${user.id}/${reference}-${Date.now()}.${ext}`;
        const { error: upErr } = await db.storage.from("payment-proofs").upload(filePath, bytes, { contentType: mime, upsert: false });
        if (upErr) return toolError("Could not upload the file. Try again.");
      }

      const { data: row, error } = await db
        .from("payment_proofs")
        .insert({
          user_id: user.id,
          reference,
          payment_id: pay?.id ?? null,
          order_id: order?.id ?? null,
          layby_id: layby?.id ?? null,
          amount,
          bank_reference: bankReference,
          file_path: filePath,
          file_name: fileName,
        })
        .select("id")
        .single();
      if (error || !row) return toolError("Could not save your proof of payment.");

      await alertStaff(`Proof of payment · ${reference}`, [
        `${user.email} sent proof for ${reference}${amount ? ` (${formatNad(amount)})` : ""}.`,
        bankReference ? `Bank reference: ${bankReference}` : "",
        filePath ? "File attached in admin." : "No file, reference only.",
        "Check FNB, then Mark paid / record the layby payment in /admin/requests.",
      ].filter(Boolean));
      return toolJson(`Thanks, your proof of payment for ${reference} is with our team. We confirm by email once it reflects in our account.`, {
        ok: true,
        proofId: row.id,
        reference,
      });
    },
  },

  {
    name: "get_my_profile",
    title: "View my profile & preferences",
    description: "Show the signed-in user's name, email, phone, notification preferences and saved addresses.",
    scope: "user",
    risk: "read",
    category: "account",
    sampleArgs: {},
    annotations: readAnnotations("My profile"),
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    async handler(_args, ctx) {
      const user = requireUser(ctx);
      if (isToolResult(user)) return user;
      const db = createAdminClient();
      const [{ data: profile }, { data: settings }, { data: addresses }] = await Promise.all([
        db.from("profiles").select("full_name, email").eq("id", user.id).maybeSingle(),
        db.from("customer_settings").select("*").eq("user_id", user.id).maybeSingle(),
        db.from("addresses").select("id, full_name, line1, city, country, is_default").eq("user_id", user.id).order("is_default", { ascending: false }),
      ]);
      const prefs = {
        emailOrderUpdates: settings?.notify_email ?? true,
        pushOrderUpdates: settings?.notify_push ?? true,
        whatsappUpdates: settings?.notify_whatsapp ?? false,
        marketingEmails: settings?.marketing_email ?? false,
      };
      const result = {
        name: profile?.full_name ?? "",
        email: profile?.email ?? user.email,
        phone: settings?.phone ?? "",
        preferences: prefs,
        addresses: addresses ?? [],
      };
      return toolJson(
        [
          `Name: ${result.name || "(not set)"}`,
          `Email: ${result.email}`,
          `Phone: ${result.phone || "(not set)"}`,
          `Order update emails: ${prefs.emailOrderUpdates ? "on" : "off"} · Push: ${prefs.pushOrderUpdates ? "on" : "off"} · WhatsApp: ${prefs.whatsappUpdates ? "on" : "off"} · Marketing emails: ${prefs.marketingEmails ? "on" : "off"}`,
          `Saved addresses: ${result.addresses.length}`,
        ].join("\n"),
        result,
      );
    },
  },

  {
    name: "update_my_profile",
    title: "Update my profile & preferences",
    description:
      "Update the signed-in user's name, phone number and notification preferences (order update emails, push, WhatsApp updates, marketing emails). Only pass the fields to change.",
    scope: "user",
    risk: "write",
    category: "account",
    sampleArgs: { phone: "+264 81 000 0000", email_order_updates: true },
    annotations: { ...writeAnnotations("Update my profile"), idempotentHint: true },
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        full_name: { type: "string" },
        phone: { type: "string", description: "Cell number, used for delivery and WhatsApp." },
        email_order_updates: { type: "boolean", description: "Emails when an order is prepared, shipped or delivered (invoices and cancellations always send)." },
        push_order_updates: { type: "boolean", description: "Push notifications in the app/browser." },
        whatsapp_updates: { type: "boolean", description: "Happy to get order updates from staff on WhatsApp." },
        marketing_emails: { type: "boolean", description: "News, specials and new arrivals by email." },
      },
    },
    async handler(args, ctx) {
      const user = requireUser(ctx);
      if (isToolResult(user)) return user;
      const db = createAdminClient();
      const changed: string[] = [];

      const fullName = textStr(args.full_name, 120);
      if (fullName) {
        const { error } = await db.from("profiles").update({ full_name: fullName }).eq("id", user.id);
        if (error) return toolError("Could not update your name.");
        changed.push("name");
      }

      const patch: Record<string, unknown> = {};
      if (args.phone !== undefined) {
        const phone = textStr(args.phone, 30);
        if (phone && !PHONE_RE.test(phone)) return toolError("That phone number doesn't look valid.");
        patch.phone = phone;
      }
      const flags: Array<[string, string]> = [
        ["email_order_updates", "notify_email"],
        ["push_order_updates", "notify_push"],
        ["whatsapp_updates", "notify_whatsapp"],
        ["marketing_emails", "marketing_email"],
      ];
      for (const [arg, col] of flags) if (typeof args[arg] === "boolean") patch[col] = args[arg];
      if (Object.keys(patch).length) {
        const { error } = await db.from("customer_settings").upsert({ user_id: user.id, ...patch, updated_at: new Date().toISOString() });
        if (error) return toolError("Could not save your preferences.");
        changed.push(...Object.keys(patch));
      }
      if (!changed.length) return toolError("Nothing to update. Pass at least one field.");
      return toolJson(`Updated: ${changed.join(", ")}.`, { ok: true, changed });
    },
  },

  {
    name: "list_my_addresses",
    title: "List my saved addresses",
    description: "List the signed-in user's saved delivery addresses (the default is used at checkout).",
    scope: "user",
    risk: "read",
    category: "account",
    sampleArgs: {},
    annotations: readAnnotations("My addresses"),
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    async handler(_args, ctx) {
      const user = requireUser(ctx);
      if (isToolResult(user)) return user;
      const { data } = await createAdminClient()
        .from("addresses")
        .select("id, full_name, line1, city, country, is_default")
        .eq("user_id", user.id)
        .order("is_default", { ascending: false })
        .order("created_at", { ascending: false });
      if (!data?.length) return toolJson("No saved addresses yet. Add one with save_address.", { addresses: [] });
      return toolJson(
        data.map((a) => `- ${a.id}${a.is_default ? " (default)" : ""}: ${a.full_name}, ${a.line1}, ${a.city}, ${a.country}`).join("\n"),
        { addresses: data },
      );
    },
  },

  {
    name: "save_address",
    title: "Save a delivery address",
    description: "Add a delivery address to the signed-in user's account, or update one by address_id. Set make_default to use it at checkout.",
    scope: "user",
    risk: "write",
    category: "account",
    sampleArgs: { full_name: "Jane Doe", line1: "12 Main St", city: "Windhoek", country: "Namibia", make_default: true },
    annotations: writeAnnotations("Save address"),
    inputSchema: {
      type: "object",
      required: ["full_name", "line1", "city"],
      additionalProperties: false,
      properties: {
        address_id: { type: "string", description: "Existing address to update." },
        full_name: { type: "string" },
        line1: { type: "string", description: "Street address, unit, suburb." },
        city: { type: "string" },
        country: { type: "string", description: "Default Namibia." },
        make_default: { type: "boolean" },
      },
    },
    async handler(args, ctx) {
      const user = requireUser(ctx);
      if (isToolResult(user)) return user;
      const row = {
        full_name: textStr(args.full_name, 120),
        line1: textStr(args.line1, 240),
        city: textStr(args.city, 80),
        country: textStr(args.country, 60) || "Namibia",
      };
      if (!row.full_name || !row.line1 || !row.city) return toolError("Name, street address and city are required.");
      const db = createAdminClient();
      const { count } = await db.from("addresses").select("id", { count: "exact", head: true }).eq("user_id", user.id);
      const makeDefault = args.make_default === true || !count;
      if (makeDefault) await db.from("addresses").update({ is_default: false }).eq("user_id", user.id);

      const addressId = textStr(args.address_id, 60);
      const { data, error } = addressId
        ? await db.from("addresses").update({ ...row, ...(makeDefault ? { is_default: true } : {}) }).eq("id", addressId).eq("user_id", user.id).select("id").maybeSingle()
        : await db.from("addresses").insert({ ...row, user_id: user.id, is_default: makeDefault }).select("id").single();
      if (error || !data) return toolError(addressId ? "That address was not found." : "Could not save the address.");
      return toolJson(`Saved address ${data.id}${makeDefault ? " as your default" : ""}: ${row.line1}, ${row.city}.`, { ok: true, addressId: data.id, default: makeDefault });
    },
  },

  {
    name: "delete_address",
    title: "Delete a saved address",
    description: "Delete one of the signed-in user's saved addresses.",
    scope: "user",
    risk: "write",
    category: "account",
    sampleArgs: { address_id: "uuid" },
    annotations: { ...writeAnnotations("Delete address", true), idempotentHint: true },
    inputSchema: {
      type: "object",
      required: ["address_id"],
      additionalProperties: false,
      properties: { address_id: { type: "string" } },
    },
    async handler(args, ctx) {
      const user = requireUser(ctx);
      if (isToolResult(user)) return user;
      const { data } = await createAdminClient()
        .from("addresses")
        .delete()
        .eq("id", textStr(args.address_id, 60))
        .eq("user_id", user.id)
        .select("id");
      if (!data?.length) return toolError("That address was not found.");
      return toolJson("Address deleted.", { ok: true });
    },
  },

  {
    name: "get_my_quotes",
    title: "View my teamwear quotes",
    description: "List teamwear quote requests made with the signed-in user's email, with their status (new, quoted, accepted, declined, closed).",
    scope: "user",
    risk: "read",
    category: "orders",
    sampleArgs: {},
    annotations: readAnnotations("My quotes"),
    inputSchema: { type: "object", additionalProperties: false, properties: {} },
    async handler(_args, ctx) {
      const user = requireUser(ctx);
      if (isToolResult(user)) return user;
      const { data } = await createAdminClient()
        .from("teamwear_quotes")
        .select("id, created_at, organisation, sport, players, sizes, status")
        .ilike("email", user.email.trim())
        .order("created_at", { ascending: false })
        .limit(20);
      if (!data?.length) return toolJson("No teamwear quotes on your email yet. Start one with request_teamwear_quote.", { quotes: [] });
      return toolJson(
        data.map((q) => `- ${q.id.slice(0, 8)} · ${q.organisation || "Team"} ${q.sport ? `(${q.sport})` : ""} · ${q.created_at.slice(0, 10)} · ${q.status}`).join("\n"),
        { quotes: data },
      );
    },
  },

  {
    name: "accept_quote",
    title: "Accept a teamwear quote",
    description: "Accept a teamwear quote that staff have priced (status 'quoted'). Staff then send the invoice. Confirm with the user first and pass confirm=true.",
    scope: "user",
    risk: "write",
    category: "orders",
    sampleArgs: { quote_id: "uuid", confirm: true },
    annotations: writeAnnotations("Accept quote"),
    inputSchema: {
      type: "object",
      required: ["quote_id", "confirm"],
      additionalProperties: false,
      properties: {
        quote_id: { type: "string", description: "Quote id (or its first 8 characters) from get_my_quotes." },
        confirm: { type: "boolean" },
        note: { type: "string", description: "Anything to add, e.g. final sizes." },
      },
    },
    async handler(args, ctx) {
      const user = requireUser(ctx);
      if (isToolResult(user)) return user;
      if (!confirmed(args)) return toolError("Confirm with the user, then call again with confirm=true.");
      const qid = textStr(args.quote_id, 60).toLowerCase();
      const db = createAdminClient();
      const { data: quotes } = await db.from("teamwear_quotes").select("id, status, organisation, notes").ilike("email", user.email.trim());
      const quote = (quotes ?? []).find((q) => q.id === qid || q.id.startsWith(qid));
      if (!quote) return toolError("That quote was not found on your email.");
      if (quote.status === "accepted") return toolJson("This quote is already accepted.", { ok: true, quoteId: quote.id });
      if (quote.status !== "quoted") return toolError(`This quote is ${quote.status}. Staff must price it before it can be accepted.`);
      const note = textStr(args.note, 1000);
      const { error } = await db
        .from("teamwear_quotes")
        .update({ status: "accepted", ...(note ? { notes: `${quote.notes}\n\nCustomer on accepting: ${note}`.trim() } : {}) })
        .eq("id", quote.id)
        .eq("status", "quoted");
      if (error) return toolError("Could not accept the quote.");
      await alertStaff(`Teamwear quote accepted · ${quote.organisation || quote.id.slice(0, 8)}`, [
        `${user.email} accepted quote ${quote.id}.`,
        note ? `Note: ${note}` : "",
        "Send the invoice and start the order.",
      ].filter(Boolean));
      return toolJson("Quote accepted. Staff will send your invoice and confirm the delivery date.", { ok: true, quoteId: quote.id, status: "accepted" });
    },
  },

  {
    name: "contact_human",
    title: "Talk to a person",
    description:
      "Hand the conversation to RAPPI staff. Returns a WhatsApp link with a pre-filled summary and emails staff the summary so they can follow up. Use when the user asks for a person, or for anything the tools can't do (layby cancellations, special orders, complaints).",
    scope: "public",
    risk: "write",
    category: "storefront",
    sampleArgs: { summary: "Customer wants 30 caps with a logo by Friday", name: "Jane", contact: "+264 81 000 0000" },
    annotations: writeAnnotations("Contact staff"),
    inputSchema: {
      type: "object",
      required: ["summary"],
      additionalProperties: false,
      properties: {
        summary: { type: "string", description: "Short summary of what the user needs, incl. order ids or SKUs." },
        name: { type: "string" },
        contact: { type: "string", description: "Email or phone to reply to (signed-in email is used if omitted)." },
        email_staff: { type: "boolean", description: "Also email the summary to staff (default true)." },
      },
    },
    async handler(args, ctx) {
      const summary = textStr(args.summary, 1500);
      if (!summary) return toolError("Give a short summary of what the user needs.");
      const name = textStr(args.name, 120);
      const contact = textStr(args.contact, 160) || ctx.user?.email || "";
      const wa = whatsappUrl(`Hi RAPPI Sports Hub${name ? `, this is ${name}` : ""}. ${summary}`.slice(0, 900));

      let emailed = false;
      if (args.email_staff !== false && contact) {
        const allowed = await consumeRateLimit(`mcp-handoff:${ctx.user?.id ?? ctx.requestIp}`, 5).catch(() => false);
        if (allowed) {
          emailed = await alertStaff(`Customer asked for a person${name ? ` · ${name}` : ""}`, [
            `From: ${name || "(no name)"} · ${contact}${ctx.user ? " (signed in)" : ""}`,
            `Via: ${ctx.clientName}`,
            summary,
          ]);
        }
      }
      return toolJson(
        [
          wa ? `Chat with our team on WhatsApp: ${wa}` : null,
          `Email: ${contactEmail()}`,
          emailed ? "We've also sent your summary to the team, and they'll get back to you." : null,
        ]
          .filter(Boolean)
          .join("\n"),
        { whatsappUrl: wa, email: contactEmail(), staffNotified: emailed },
      );
    },
  },
];
