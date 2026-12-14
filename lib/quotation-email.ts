import "server-only";

import { escapeHtml } from "@/lib/html-escape";
import { formatInvoiceMoney, invoiceSeller } from "@/lib/invoice-pdf";
import type { QuotationPdfData } from "@/lib/quotation-pdf";
import { QUOTATION_VALID_DAYS, quotationFilename } from "@/lib/quotation-pdf";
import { documentOffer } from "@/lib/black-friday-documents";
import { quotationTotals } from "@/lib/quotation-totals";
import { brandLogoUrl, sendPdfEmail } from "@/lib/resend-pdf";

export async function sendQuotationEmail(data: QuotationPdfData, pdf: Uint8Array, to: string) {
  const seller = invoiceSeller();
  const logo = escapeHtml(brandLogoUrl());
  const name = escapeHtml(seller.legalName);
  const offer = documentOffer(
    data.items
      .filter((item) => !item.soldOut)
      .map((item) => ({ code: item.code, qty: item.qty, unitPrice: item.unitPrice })),
    data.createdAt,
  );
  const soldOut = data.items.filter((item) => item.soldOut);
  const totals = quotationTotals(data.subtotal, offer.discountTotal);
  await sendPdfEmail({
    to,
    subject: `Quotation ${data.id} - ${seller.legalName}`,
    filename: quotationFilename(data.id),
    pdf,
    html: [
      `<div style="font-family:Arial,sans-serif;color:#111;max-width:560px">`,
      `<div style="background:#ffffff;border-bottom:3px solid #5eff38;padding:16px 0">`,
      `<img src="${logo}" alt="${name}" width="160" style="display:block;height:auto" />`,
      `</div>`,
      `<p>Your quotation <strong>${escapeHtml(data.id)}</strong> is attached.</p>`,
      `<p>Total: <strong>${escapeHtml(formatInvoiceMoney(totals.total))}</strong>, including ${totals.vatRate}% VAT (${escapeHtml(formatInvoiceMoney(totals.vat))}) and delivery within Namibia (${escapeHtml(formatInvoiceMoney(totals.delivery))}).</p>`,
      soldOut.length
        ? `<p>Sold out, not included in the total: ${soldOut.map((item) => `<strong>${escapeHtml(item.code)}</strong> ${escapeHtml(item.name)} (${escapeHtml(item.sizeLabel)})`).join(", ")}.</p>`
        : "",
      `<p>Valid for ${QUOTATION_VALID_DAYS} days. This quotation does not reserve stock. This is not a tax invoice.</p>`,
      `<p>${name}</p>`,
      `</div>`,
    ].join(""),
  });
}
