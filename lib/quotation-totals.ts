import { quoteVat, roundMoney } from "@/lib/vat";

/** Quotations are priced for delivery in Namibia: flat delivery plus Namibian VAT. */
export const QUOTATION_VAT_COUNTRY = "Namibia";
export const QUOTATION_DELIVERY = 150;

export type QuotationTotals = {
  subtotal: number;
  discount: number;
  delivery: number;
  vatRate: number;
  vat: number;
  total: number;
};

/** Same order as checkout: VAT is charged on goods after discounts plus delivery. */
export function quotationTotals(subtotal: number, discount = 0): QuotationTotals {
  const net = roundMoney(subtotal - discount + QUOTATION_DELIVERY);
  const vat = quoteVat(QUOTATION_VAT_COUNTRY, net);
  return {
    subtotal: roundMoney(subtotal),
    discount: roundMoney(discount),
    delivery: QUOTATION_DELIVERY,
    vatRate: vat.rate,
    vat: vat.amount,
    total: vat.total,
  };
}
