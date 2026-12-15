import type { Market } from "@/lib/i18n/config";

/**
 * Catalogue shoe sizes are EU. Namibia buys in UK sizes, so the NA market
 * shows only the Namibian (UK) size; the EU market keeps plain EU sizes.
 *
 * Values follow Joma's own UK store (joma-sport.com/en_GB), which labels the
 * same size codes as the Spanish store, e.g. Supercross EU 42.5 = UK 8.
 * Joma UK labels kids sizes 4C–13.5C and 1Y+; shown here as plain UK numbers.
 * EU sizes Joma UK never lists (34.5, 38.5, 39.5) sit between their neighbours.
 */
export const EU_TO_UK: Record<string, string> = {
  "20": "2",
  "21": "3",
  "22": "4",
  "23": "5",
  "24": "6",
  "25": "7",
  "26": "8",
  "27": "9",
  "28": "10",
  "29": "11",
  "30": "12",
  "31": "12.5",
  "32": "13",
  "33": "13.5",
  "33.5": "1",
  "34": "1.5",
  "34.5": "2",
  "35": "2",
  "35.5": "2.5",
  "36": "3",
  "36.5": "3.5",
  "37": "4",
  "37.5": "4.5",
  "38": "5",
  "38.5": "5",
  "39": "5.5",
  "39.5": "6",
  "40": "6",
  "40.5": "6.5",
  "41": "7",
  "42": "7.5",
  "42.5": "8",
  "43": "8.5",
  "43.5": "9",
  "44": "9",
  "44.5": "9.5",
  "45": "10",
  "45.5": "10.5",
  "46": "11",
  "47": "11.5",
  "48": "12",
  "49": "13",
  "50": "14",
};

/** UK size for an EU shoe size, or null for anything else (S, M, XL, S01, ONE…). */
export function ukShoeSize(size: string): string | null {
  return EU_TO_UK[size.trim()] ?? null;
}

/** Namibian (UK) size for display, or null when the size stays as-is. */
export function marketShoeSize(size: string, market: Market | undefined): { uk: string; eu: string } | null {
  if (market !== "na") return null;
  const uk = ukShoeSize(size);
  return uk ? { uk, eu: size.trim() } : null;
}

/**
 * Pack breakdown like "39×1, 40×2" in Namibian sizes for the NA market
 * ("5.5×1, 6×2"). Only call it for footwear; other text is returned as-is.
 */
export function marketSplitText(split: string, market: Market | undefined): string {
  if (market !== "na") return split;
  return split.replace(/(^|[,·]\s*)(\d{2}(?:\.5)?)×/g, (whole, lead: string, eu: string) => {
    const uk = ukShoeSize(eu);
    return uk ? `${lead}${uk}×` : whole;
  });
}

/** Staff view (admin, Odoo): Namibian size with the EU box size, e.g. "8 (EU 42.5)". */
export function staffSizeLabel(size: string): string {
  const uk = ukShoeSize(size);
  return uk ? `${uk} (EU ${size.trim()})` : size;
}
