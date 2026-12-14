import { readFile } from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { documentOffer } from "@/lib/black-friday-documents";
import { formatInvoiceDate, formatInvoiceMoney, invoiceSeller } from "@/lib/invoice-pdf";
import { PDF_PHOTO_COLUMN, PDF_PHOTO_SIZE, drawItemPhoto, embedItemPhotos } from "@/lib/pdf-item-photos";
import { VERIFY_BOX_HEIGHT, drawVerifyBox } from "@/lib/pdf-verify-box";
import { quotationTotals } from "@/lib/quotation-totals";

export const QUOTATION_VALID_DAYS = 14;

export type QuotationPdfItem = {
  code: string;
  name: string;
  sizeLabel: string;
  qty: number;
  unitPrice: number;
  lineTotal: number;
  /** Requested but sold out: listed for the customer, not priced into the total. */
  soldOut?: boolean;
};

export type QuotationPdfData = {
  id: string;
  createdAt: string;
  email: string | null;
  items: QuotationPdfItem[];
  subtotal: number;
};

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 48;
const HEADER_HEIGHT = 96;
const INK = rgb(0.1, 0.1, 0.1);
const MUTED = rgb(0.35, 0.35, 0.35);
const RULE = rgb(0.82, 0.82, 0.82);
const HEADER_BG = rgb(1, 1, 1);
const LIME = rgb(0.37, 1, 0.22);
const FREE_GREEN = rgb(0.18, 0.54, 0.07);
const SOLD_OUT_RED = rgb(0.75, 0.13, 0.18);
const LOGO_FILE = path.join(process.cwd(), "public", "brand", "logo-pdf.png");
const LOGO_NATIVE_WIDTH = 1416;
const LOGO_NATIVE_HEIGHT = 895;

export function quotationFilename(id: string) {
  return `quotation-${id}.pdf`;
}

export function quotationValidUntil(iso: string) {
  const date = new Date(iso);
  date.setUTCDate(date.getUTCDate() + QUOTATION_VALID_DAYS);
  return date.toISOString();
}

function pdfSafe(value: string) {
  return value
    .replace(/\s*[\u00b7\u2022]\s*/g, " - ")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/\u00b7/g, " - ")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, "?");
}

function wrap(text: string, font: PDFFont, size: number, maxWidth: number) {
  const words = pdfSafe(text).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) <= maxWidth) {
      current = next;
      continue;
    }
    if (current) lines.push(current);
    if (font.widthOfTextAtSize(word, size) <= maxWidth) {
      current = word;
      continue;
    }
    let chunk = "";
    for (const ch of word) {
      const trial = chunk + ch;
      if (font.widthOfTextAtSize(trial, size) <= maxWidth) {
        chunk = trial;
      } else {
        if (chunk) lines.push(chunk);
        chunk = ch;
      }
    }
    current = chunk;
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

function drawRight(page: PDFPage, text: string, font: PDFFont, size: number, x: number, y: number, color = INK) {
  page.drawText(text, { x: x - font.widthOfTextAtSize(text, size), y, size, font, color });
}

async function embedBrandLogo(doc: PDFDocument) {
  try {
    const bytes = await readFile(LOGO_FILE);
    return await doc.embedPng(bytes);
  } catch (err) {
    console.error("quotation logo", err);
    return null;
  }
}

function drawBrandHeader(page: PDFPage, logo: PDFImage | null, bold: PDFFont) {
  page.drawRectangle({
    x: 0,
    y: PAGE_HEIGHT - HEADER_HEIGHT,
    width: PAGE_WIDTH,
    height: HEADER_HEIGHT,
    color: HEADER_BG,
  });
  page.drawRectangle({
    x: 0,
    y: PAGE_HEIGHT - HEADER_HEIGHT,
    width: PAGE_WIDTH,
    height: 3,
    color: LIME,
  });
  if (logo) {
    const height = 58;
    const width = height * (LOGO_NATIVE_WIDTH / LOGO_NATIVE_HEIGHT);
    page.drawImage(logo, {
      x: MARGIN,
      y: PAGE_HEIGHT - HEADER_HEIGHT + (HEADER_HEIGHT - height) / 2,
      width,
      height,
    });
  }
  drawRight(page, "QUOTATION", bold, 18, PAGE_WIDTH - MARGIN, PAGE_HEIGHT - 42, INK);
}

export async function buildQuotationPdf(data: QuotationPdfData): Promise<Uint8Array> {
  const seller = invoiceSeller();
  const doc = await PDFDocument.create();
  const [regular, bold, logo] = await Promise.all([
    doc.embedFont(StandardFonts.Helvetica),
    doc.embedFont(StandardFonts.HelveticaBold),
    embedBrandLogo(doc),
  ]);
  const offer = documentOffer(
    data.items
      .filter((item) => !item.soldOut)
      .map((item) => ({ code: item.code, qty: item.qty, unitPrice: item.unitPrice })),
    data.createdAt,
  );
  const hasSoldOut = data.items.some((item) => item.soldOut);
  const photos = await embedItemPhotos(doc, [
    ...data.items.map((item) => item.code),
    ...offer.gifts.map((gift) => gift.code),
  ]);
  const photoColumn = photos.size ? PDF_PHOTO_COLUMN : 0;
  const totals = quotationTotals(data.subtotal, offer.discountTotal);

  const cols = {
    photo: MARGIN,
    code: MARGIN + photoColumn,
    name: MARGIN + photoColumn + 78,
    size: PAGE_WIDTH - MARGIN - 210,
    qty: PAGE_WIDTH - MARGIN - 128,
    unit: PAGE_WIDTH - MARGIN - 88,
    amount: PAGE_WIDTH - MARGIN,
  };
  const nameWidth = cols.size - cols.name - 8;
  const sizeWidth = cols.qty - cols.size - 16;
  const notes = [
    "Amounts are in Namibian dollars (N$).",
    `Includes ${totals.vatRate}% Namibian VAT and N$${totals.delivery} delivery within Namibia.`,
    ...(hasSoldOut ? ["Items marked SOLD OUT are not available right now and are not included in the total."] : []),
    "This quotation does not reserve stock.",
    `Valid for ${QUOTATION_VALID_DAYS} days, until ${formatInvoiceDate(quotationValidUntil(data.createdAt))}.`,
    "This is not a tax invoice.",
  ];

  let page: PDFPage | null = null;
  let y = 0;
  let pageNo = 0;

  const stampPageNumber = () => {
    if (!page) return;
    page.drawText(`Page ${pageNo}`, {
      x: MARGIN,
      y: 28,
      size: 8,
      font: regular,
      color: MUTED,
    });
  };

  const drawTableHead = (current: PDFPage) => {
    current.drawLine({
      start: { x: MARGIN, y },
      end: { x: PAGE_WIDTH - MARGIN, y },
      thickness: 0.8,
      color: RULE,
    });
    y -= 16;
    current.drawText("Code", { x: cols.code, y, size: 8, font: bold, color: MUTED });
    current.drawText("Item", { x: cols.name, y, size: 8, font: bold, color: MUTED });
    current.drawText("Size", { x: cols.size, y, size: 8, font: bold, color: MUTED });
    drawRight(current, "Qty", bold, 8, cols.qty + 18, y, MUTED);
    drawRight(current, "Unit", bold, 8, cols.unit + 36, y, MUTED);
    drawRight(current, "Amount", bold, 8, cols.amount, y, MUTED);
    y -= 8;
    current.drawLine({
      start: { x: MARGIN, y },
      end: { x: PAGE_WIDTH - MARGIN, y },
      thickness: 0.6,
      color: RULE,
    });
    y -= 16;
  };

  const ensureSpace = (needed: number) => {
    if (page && y - needed >= 56) return;
    stampPageNumber();
    page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    pageNo += 1;
    drawBrandHeader(page, logo, bold);
    y = PAGE_HEIGHT - HEADER_HEIGHT - 20;

    if (pageNo === 1) {
      page.drawText(pdfSafe(seller.legalName.toUpperCase()), { x: MARGIN, y, size: 12, font: bold, color: INK });
      y -= 16;
      const sellerLines = [seller.address, seller.city, seller.email].filter(Boolean);
      if (seller.vatNumber) sellerLines.push(`VAT ${seller.vatNumber}`);
      for (const line of sellerLines) {
        page.drawText(pdfSafe(line), { x: MARGIN, y, size: 9, font: regular, color: MUTED });
        y -= 12;
      }
      y -= 8;
      page.drawText(pdfSafe(`Quotation ${data.id}`), { x: MARGIN, y, size: 10, font: bold, color: INK });
      drawRight(page, formatInvoiceDate(data.createdAt), regular, 10, PAGE_WIDTH - MARGIN, y);
      y -= 14;
      if (data.email) {
        const prepared = wrap(`Prepared for ${data.email}`, regular, 9, PAGE_WIDTH - MARGIN * 2);
        for (const line of prepared) {
          page.drawText(line, { x: MARGIN, y, size: 9, font: regular, color: MUTED });
          y -= 12;
        }
      }
      y -= 6;
    }

    drawTableHead(page);
  };

  ensureSpace(220);

  for (const item of data.items) {
    const nameLines = wrap(item.name, regular, 9, nameWidth);
    if (item.soldOut) nameLines.push("Sold out - not included in total");
    const sizeLines = wrap(item.sizeLabel, regular, 8, sizeWidth);
    const photo = photos.get(item.code);
    const rowHeight = Math.max(
      16,
      Math.max(nameLines.length, sizeLines.length) * 11 + 6,
      photoColumn ? PDF_PHOTO_SIZE + 8 : 0,
    );
    ensureSpace(rowHeight);
    const current = page!;
    if (photo) drawItemPhoto(current, photo, cols.photo, y + 9);
    current.drawText(pdfSafe(item.code), { x: cols.code, y, size: 8, font: regular, color: INK });
    drawRight(current, String(item.qty), regular, 9, cols.qty + 18, y, item.soldOut ? MUTED : INK);
    drawRight(current, formatInvoiceMoney(item.unitPrice), regular, 9, cols.unit + 36, y, item.soldOut ? MUTED : INK);
    if (item.soldOut) drawRight(current, "SOLD OUT", bold, 9, cols.amount, y, SOLD_OUT_RED);
    else drawRight(current, formatInvoiceMoney(item.lineTotal), regular, 9, cols.amount, y);
    let nameY = y;
    nameLines.forEach((line, index) => {
      const note = item.soldOut && index === nameLines.length - 1;
      current.drawText(line, {
        x: cols.name,
        y: nameY,
        size: note ? 8 : 9,
        font: note ? bold : regular,
        color: note ? SOLD_OUT_RED : item.soldOut ? MUTED : INK,
      });
      nameY -= 11;
    });
    let sizeY = y;
    for (const line of sizeLines) {
      current.drawText(line, { x: cols.size, y: sizeY, size: 8, font: regular, color: INK });
      sizeY -= 11;
    }
    y -= rowHeight;
  }

  for (const gift of offer.gifts) {
    const label = `FREE GIFT: ${gift.name}${gift.forCode ? ` (Black Friday, with ${gift.forCode})` : ` (Black Friday, ${gift.reason})`}`;
    const nameLines = wrap(label, bold, 9, nameWidth);
    const photo = photos.get(gift.code);
    const rowHeight = Math.max(16, nameLines.length * 11 + 6, photoColumn ? PDF_PHOTO_SIZE + 8 : 0);
    ensureSpace(rowHeight);
    const current = page!;
    if (photo) drawItemPhoto(current, photo, cols.photo, y + 9);
    current.drawText(pdfSafe(gift.code), { x: cols.code, y, size: 8, font: regular, color: INK });
    drawRight(current, String(gift.qty), regular, 9, cols.qty + 18, y);
    drawRight(current, "FREE", bold, 9, cols.unit + 36, y, FREE_GREEN);
    drawRight(current, "FREE", bold, 9, cols.amount, y, FREE_GREEN);
    let nameY = y;
    for (const line of nameLines) {
      current.drawText(line, { x: cols.name, y: nameY, size: 9, font: bold, color: FREE_GREEN });
      nameY -= 11;
    }
    y -= rowHeight;
  }

  const noteLines = notes.flatMap((note) => wrap(note, regular, 9, PAGE_WIDTH - MARGIN * 2));
  const dealRows = offer.discounts.length ? offer.discounts.length * 16 : 0;
  ensureSpace(48 + 3 * 16 + 22 + dealRows + noteLines.length * 12 + VERIFY_BOX_HEIGHT + 16);
  const totalsPage = page!;
  totalsPage.drawLine({
    start: { x: MARGIN, y },
    end: { x: PAGE_WIDTH - MARGIN, y },
    thickness: 0.8,
    color: RULE,
  });
  y -= 22;
  const totalsX = PAGE_WIDTH - MARGIN - (offer.discounts.length ? 300 : 220);
  const row = (label: string, amount: string, color = MUTED) => {
    totalsPage.drawText(pdfSafe(label), { x: totalsX, y, size: 9.5, font: regular, color });
    drawRight(totalsPage, amount, regular, 10, PAGE_WIDTH - MARGIN, y, color === MUTED ? INK : color);
    y -= 16;
  };
  row("Subtotal", formatInvoiceMoney(totals.subtotal));
  for (const deal of offer.discounts) {
    row(`Black Friday: ${deal.label}`, `-${formatInvoiceMoney(deal.amount)}`, FREE_GREEN);
  }
  row("Delivery (Namibia)", formatInvoiceMoney(totals.delivery));
  row(`VAT ${totals.vatRate}%`, formatInvoiceMoney(totals.vat));
  y -= 6;
  totalsPage.drawLine({
    start: { x: totalsX, y: y + 12 },
    end: { x: PAGE_WIDTH - MARGIN, y: y + 12 },
    thickness: 0.6,
    color: RULE,
  });
  totalsPage.drawText("Total (incl. VAT)", { x: totalsX, y, size: 12, font: bold, color: INK });
  drawRight(totalsPage, formatInvoiceMoney(totals.total), bold, 12, PAGE_WIDTH - MARGIN, y);
  y -= 22;
  for (const line of noteLines) {
    totalsPage.drawText(line, { x: MARGIN, y, size: 9, font: regular, color: MUTED });
    y -= 12;
  }
  y -= 4;
  drawVerifyBox(totalsPage, { id: data.id, x: MARGIN, top: y, width: PAGE_WIDTH - MARGIN * 2, regular, bold });
  stampPageNumber();

  return doc.save();
}
