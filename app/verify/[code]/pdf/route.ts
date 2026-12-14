import { readQuotationItems } from "@/lib/bag-quotation";
import { parseDocumentVerifyCode } from "@/lib/document-verify";
import { buildQuotationPdf, quotationFilename } from "@/lib/quotation-pdf";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Re-download a quotation PDF from its verify page. The signed verify code printed on
 * the document is the key; the customer's email is left off this copy.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const parsed = parseDocumentVerifyCode(decodeURIComponent(code));
  if (!parsed || parsed.kind !== "quote") return new Response("Not found", { status: 404 });

  const { data: quote } = await createAdminClient()
    .from("bag_quotations")
    .select("id, created_at, subtotal, items")
    .eq("id", parsed.id)
    .maybeSingle();
  const items = quote ? readQuotationItems(quote.items) : null;
  const subtotal = Number(quote?.subtotal);
  if (!quote || !items || !(subtotal > 0)) return new Response("Not found", { status: 404 });

  const pdf = await buildQuotationPdf({ id: quote.id, createdAt: quote.created_at, email: null, items, subtotal });
  return new Response(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${quotationFilename(quote.id)}"`,
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
