import hiddenPackCodes from "@/data/hidden-pack-codes.json";
import jomaDroppedCodes from "@/data/joma-dropped-codes.json";

/**
 * Never shown: pack-policy hidden SKUs (broken / hidden packs, e.g. 700133.100)
 * and products Joma no longer sells (written by scripts/joma-weekly-sync.mjs;
 * a code leaves the list when Joma lists it again).
 */
const DELIBERATELY_HIDDEN = new Set([...hiddenPackCodes, ...jomaDroppedCodes]);

type VisProduct = {
  code: string;
  available?: boolean;
  stockQty?: number | null;
  totalQty?: number | null;
  price?: number | null;
};

export function isDeliberatelyHidden(p: Pick<VisProduct, "code">) {
  return DELIBERATELY_HIDDEN.has(p.code);
}

/**
 * Unavailable only because stock is 0: shown in Joma folder listings (portal order)
 * and on its product page as "Sold out", never buyable. The daily stock sync flips
 * `available` back to true when stock returns. Hidden packs, unavailable rows that
 * still carry stock and zero-price stubs stay hidden.
 */
export function isZeroStockVisible(p: VisProduct) {
  if (p.available !== false) return false;
  if (isDeliberatelyHidden(p)) return false;
  const stock = Number(p.stockQty ?? p.totalQty ?? 0);
  if (stock > 0) return false;
  return Number(p.price ?? 0) > 0;
}
