/**
 * Shop-floor names for supplier folder and tab labels. Display only: keys, URLs and
 * image lookups keep using the supplier label, so links and pictures do not change.
 */
const EXACT: Record<string, string> = {
  "nuevo fw26": "New in",
  "nuevo": "New in",
  "teamwer collections": "Teamwear collections",
  "teamwer": "Teamwear",
  "sudaderas": "Sweatshirts",
  "sweatshirt-sudadera": "Sweatshirts",
  "vest-vest": "Vests",
  "semi-dry and hard terrain": "Firm ground",
  "terreno semiseco and duro": "Firm ground",
  "terreno semiseco y duro": "Firm ground",
  "track-suit": "Tracksuits",
  "bermuda": "Shorts",
  "long trousers": "Trousers",
  "shin bars": "Shin guards",
};

/** Supplier season codes: "R-CITY SS25" -> "R-CITY". Club seasons like "25/26" stay. */
const SEASON = /\s+(?:FW|SS|AW)\d{2}\b/gi;

export function retailLabel(label: string | null | undefined): string {
  const raw = String(label ?? "").trim();
  if (!raw) return raw;
  const exact = EXACT[raw.toLowerCase()];
  if (exact) return exact;
  let out = raw.replace(SEASON, "").trim();
  if (/^(?:FW|SS|AW)\d{2}\s+/i.test(out)) out = out.replace(/^(?:FW|SS|AW)\d{2}\s+/i, "");
  // "SWEATSHIRT-SUDADERA", "VEST-VEST": English and Spanish names joined by a dash.
  const pair = out.match(/^([A-Z][A-Z ]{2,})-([A-Z][A-Z ]{2,})$/);
  if (pair && !/\s/.test(pair[1]) && !/\s/.test(pair[2])) out = pair[1];
  const again = EXACT[out.toLowerCase()];
  return again ?? (out || raw);
}
