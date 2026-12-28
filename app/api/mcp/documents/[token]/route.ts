import { NextResponse } from "next/server";
import { buildInvoicePdf, invoiceFilename, loadInvoiceData } from "@/lib/invoice-pdf";
import { buildLaybyPdf, laybyPdfFilename } from "@/lib/layby-pdf";
import { loadLaybyDoc } from "@/lib/layby-server";
import { verifyDocumentLink } from "@/lib/mcp/oauth";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Signed, short-lived PDF links that the MCP hands to a signed-in shopper
 * (get_invoice / get_my_laybys). Ownership is checked again on every download.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const link = verifyDocumentLink(decodeURIComponent((await params).token));
  if (!link) return NextResponse.json({ error: "This link has expired. Ask your assistant for a new one." }, { status: 410 });

  try {
    if (link.k === "invoice") {
      const data = await loadInvoiceData(link.id);
      if (!data || data.order.user_id !== link.u) return NextResponse.json({ error: "Invoice not found." }, { status: 404 });
      const pdf = await buildInvoicePdf(data);
      return new NextResponse(Buffer.from(pdf), {
        headers: {
          "Content-Type": "application/pdf",
          "Cache-Control": "private, no-store",
          "Content-Disposition": `inline; filename="${invoiceFilename(data.order.id)}"`,
        },
      });
    }

    const { data: layby } = await createAdminClient().from("laybys").select("id, user_id").eq("id", link.id).maybeSingle();
    if (!layby || layby.user_id !== link.u) return NextResponse.json({ error: "Layby not found." }, { status: 404 });
    const doc = await loadLaybyDoc(link.id);
    if (!doc) return NextResponse.json({ error: "Layby not found." }, { status: 404 });
    const pdf = await buildLaybyPdf(doc);
    return new NextResponse(Buffer.from(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Cache-Control": "private, no-store",
        "Content-Disposition": `inline; filename="${laybyPdfFilename(link.id)}"`,
      },
    });
  } catch (err) {
    console.error("mcp document", err);
    return NextResponse.json({ error: "Could not build the document." }, { status: 500 });
  }
}
