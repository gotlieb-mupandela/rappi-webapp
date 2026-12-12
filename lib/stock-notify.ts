import "server-only";

import { escapeHtml } from "@/lib/html-escape";
import { invoiceSeller } from "@/lib/invoice-pdf";
import { metaSiteUrl } from "@/lib/meta/site";
import { emailMoney, INK, MUTED, RULE } from "@/lib/order-emails";
import { brandLogoUrl, sendEmail } from "@/lib/resend-pdf";
import { contactEmail } from "@/lib/site-contact";
import { createAdminClient } from "@/lib/supabase/admin";

function renderBackInStockEmail(input: {
  customerName: string | null;
  productCode: string;
  productName: string;
  size: string;
  price: number;
  imageUrl: string | null;
  siteUrl: string;
}) {
  const seller = invoiceSeller();
  const logoUrl = brandLogoUrl();
  const productUrl = `${input.siteUrl.replace(/\/$/, "")}/product/${encodeURIComponent(input.productCode)}`;
  const greeting = input.customerName ? `Hi ${input.customerName},` : "Hi there,";
  const sizeLine = input.size ? ` (Size ${input.size})` : "";
  const priceText = emailMoney(input.price);
  const subject = `Now in stock: ${input.productName}`;

  const html = `<!doctype html>
<html>
<body style="margin:0;padding:24px;background:#f7f7f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:${INK};">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid ${RULE};">
    <tr>
      <td style="padding:24px 28px;border-bottom:1px solid ${RULE};">
        <img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(seller.legalName)}" height="28" style="display:block;border:0;" />
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        <p style="margin:0 0 12px;font-size:15px;line-height:1.5;">${escapeHtml(greeting)}</p>
        <p style="margin:0 0 20px;font-size:15px;line-height:1.5;">
          Good news: the item you asked to be notified about has arrived and is now in stock.
        </p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid ${RULE};margin-bottom:24px;">
          <tr>
            ${
              input.imageUrl
                ? `<td width="96" style="padding:12px;vertical-align:top;"><img src="${escapeHtml(input.imageUrl)}" alt="${escapeHtml(input.productName)}" width="84" style="display:block;border:0;object-fit:contain;" /></td>`
                : ""
            }
            <td style="padding:14px;vertical-align:top;">
              <p style="margin:0 0 4px;font-size:12px;color:${MUTED};font-family:monospace;">${escapeHtml(input.productCode)}</p>
              <p style="margin:0 0 6px;font-size:15px;font-weight:600;color:${INK};">${escapeHtml(input.productName)}${escapeHtml(sizeLine)}</p>
              <p style="margin:0;font-size:15px;font-weight:700;color:${INK};">${escapeHtml(priceText)}</p>
            </td>
          </tr>
        </table>
        <a href="${escapeHtml(productUrl)}" style="display:inline-block;background:${INK};color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 22px;">
          View product
        </a>
        <p style="margin:24px 0 0;font-size:12px;line-height:1.5;color:${MUTED};">
          Stock can move quickly. Reply to ${escapeHtml(contactEmail())} if you need help with sizing or team orders.
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    greeting,
    "",
    `Good news: ${input.productName}${sizeLine} (${input.productCode}) is now in stock at ${priceText}.`,
    "",
    `View product: ${productUrl}`,
    "",
    `${seller.legalName} — ${contactEmail()}`,
  ].join("\n");

  return { subject, html, text };
}

function renderConfirmationEmail(input: {
  customerName: string | null;
  productCode: string;
  productName: string;
  size: string;
  price: number;
  imageUrl: string | null;
  siteUrl: string;
}) {
  const seller = invoiceSeller();
  const logoUrl = brandLogoUrl();
  const productUrl = `${input.siteUrl.replace(/\/$/, "")}/product/${encodeURIComponent(input.productCode)}`;
  const greeting = input.customerName ? `Hi ${input.customerName},` : "Hi there,";
  const sizeLine = input.size ? ` (Size ${input.size})` : "";
  const priceText = input.price > 0 ? emailMoney(input.price) : "";
  const subject = `We'll notify you: ${input.productName}`;

  const html = `<!doctype html>
<html>
<body style="margin:0;padding:24px;background:#f7f7f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:${INK};">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid ${RULE};">
    <tr>
      <td style="padding:24px 28px;border-bottom:1px solid ${RULE};">
        <img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(seller.legalName)}" height="28" style="display:block;border:0;" />
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        <p style="margin:0 0 12px;font-size:15px;line-height:1.5;">${escapeHtml(greeting)}</p>
        <p style="margin:0 0 20px;font-size:15px;line-height:1.5;">
          You're on the list! We'll send you an email as soon as this item arrives and is available to order.
        </p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid ${RULE};margin-bottom:24px;">
          <tr>
            ${
              input.imageUrl
                ? `<td width="96" style="padding:12px;vertical-align:top;"><img src="${escapeHtml(input.imageUrl)}" alt="${escapeHtml(input.productName)}" width="84" style="display:block;border:0;object-fit:contain;" /></td>`
                : ""
            }
            <td style="padding:14px;vertical-align:top;">
              <p style="margin:0 0 4px;font-size:12px;color:${MUTED};font-family:monospace;">${escapeHtml(input.productCode)}</p>
              <p style="margin:0 0 6px;font-size:15px;font-weight:600;color:${INK};">${escapeHtml(input.productName)}${escapeHtml(sizeLine)}</p>
              ${priceText ? `<p style="margin:0;font-size:15px;font-weight:700;color:${INK};">${escapeHtml(priceText)}</p>` : ""}
            </td>
          </tr>
        </table>
        <a href="${escapeHtml(productUrl)}" style="display:inline-block;background:${INK};color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 22px;">
          View product
        </a>
        <p style="margin:24px 0 0;font-size:12px;line-height:1.5;color:${MUTED};">
          No further action needed — we'll alert you the moment it's in stock. Questions? Email ${escapeHtml(contactEmail())}.
        </p>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    greeting,
    "",
    `You're on the list! We'll email you as soon as ${input.productName}${sizeLine} (${input.productCode}) is back in stock.${priceText ? ` Price: ${priceText}.` : ""}`,
    "",
    `View product: ${productUrl}`,
    "",
    `${seller.legalName} — ${contactEmail()}`,
  ].join("\n");

  return { subject, html, text };
}

export async function sendStockNotifyConfirmationEmail(input: {
  email: string;
  customerName: string | null;
  productCode: string;
  productName: string;
  size: string;
}) {
  const admin = createAdminClient();
  const { data: prod } = await admin
    .from("products")
    .select("display_name, name, price, image_url")
    .eq("code", input.productCode)
    .maybeSingle();

  const mail = renderConfirmationEmail({
    customerName: input.customerName,
    productCode: input.productCode,
    productName: prod?.display_name || prod?.name || input.productName,
    size: input.size,
    price: Number(prod?.price) || 0,
    imageUrl: prod?.image_url || null,
    siteUrl: metaSiteUrl(),
  });

  await sendEmail({
    to: input.email,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
  });
}

export async function sendPendingStockNotifications(limit = 100) {
  const admin = createAdminClient();
  const { data: pending, error } = await admin
    .from("stock_notifications")
    .select("id, email, customer_name, product_code, product_name, size")
    .is("notified_at", null)
    .order("created_at", { ascending: true })
    .limit(limit);

  if (error) {
    return { checked: 0, sent: 0, failed: 0, error: error.message };
  }
  if (!pending?.length) {
    return { checked: 0, sent: 0, failed: 0 };
  }

  const codes = [...new Set(pending.map((r) => r.product_code))];
  const { data: products, error: prodErr } = await admin
    .from("products")
    .select("id, code, display_name, name, price, image_url, available, stock_qty")
    .in("code", codes);

  if (prodErr) {
    return { checked: pending.length, sent: 0, failed: 0, error: prodErr.message };
  }

  const productByCode = new Map((products ?? []).map((p) => [p.code, p]));
  const inStockProductIds = (products ?? [])
    .filter((p) => p.available && Number(p.stock_qty) > 0)
    .map((p) => p.id);

  const sizeStockByProduct = new Map<string, Set<string>>();
  if (inStockProductIds.length) {
    const { data: sizeRows } = await admin
      .from("product_sizes")
      .select("product_id, size, stock")
      .in("product_id", inStockProductIds)
      .gt("stock", 0);
    for (const s of sizeRows ?? []) {
      const set = sizeStockByProduct.get(s.product_id) ?? new Set<string>();
      set.add(s.size);
      sizeStockByProduct.set(s.product_id, set);
    }
  }

  const siteUrl = metaSiteUrl();
  let sent = 0;
  let failed = 0;

  for (const row of pending) {
    const prod = productByCode.get(row.product_code);
    if (!prod || !prod.available || !(Number(prod.stock_qty) > 0)) continue;
    if (row.size) {
      const availableSizes = sizeStockByProduct.get(prod.id);
      if (availableSizes && availableSizes.size > 0 && !availableSizes.has(row.size)) {
        continue;
      }
    }

    try {
      const mail = renderBackInStockEmail({
        customerName: row.customer_name,
        productCode: prod.code,
        productName: prod.display_name || prod.name || row.product_name,
        size: row.size,
        price: Number(prod.price) || 0,
        imageUrl: prod.image_url || null,
        siteUrl,
      });
      await sendEmail({
        to: row.email,
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
      });
      await admin
        .from("stock_notifications")
        .update({ notified_at: new Date().toISOString(), last_error: null })
        .eq("id", row.id);
      sent += 1;
    } catch (err) {
      failed += 1;
      await admin
        .from("stock_notifications")
        .update({ last_error: String(err instanceof Error ? err.message : err).slice(0, 500) })
        .eq("id", row.id);
    }
  }

  return { checked: pending.length, sent, failed };
}
