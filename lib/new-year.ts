/**
 * New Year season, layered on the normal storefront (no layout changes).
 * Windhoek time (UTC+2, no DST): countdown from 27 Dec, then "Happy New Year" until 7 Jan.
 * NEXT_PUBLIC_NEW_YEAR_THEME=on forces it (preview), =off hides it.
 */
const WINDHOEK_OFFSET_MS = 2 * 3_600_000;
export const NEW_YEAR_PATH = "/new-collections-2027";

export type NewYearPhase = { phase: "countdown"; target: number; year: number } | { phase: "celebrate"; year: number } | null;

export function newYearPhase(now = Date.now()): NewYearPhase {
  const override = process.env.NEXT_PUBLIC_NEW_YEAR_THEME?.trim().toLowerCase();
  if (override === "off" || override === "false" || override === "0") return null;

  const local = new Date(now + WINDHOEK_OFFSET_MS);
  const month = local.getUTCMonth();
  const day = local.getUTCDate();
  const year = local.getUTCFullYear();

  if (month === 11 && day >= 27) {
    // Midnight 1 Jan, Windhoek, as a UTC timestamp.
    const target = Date.UTC(year + 1, 0, 1) - WINDHOEK_OFFSET_MS;
    return { phase: "countdown", target, year: year + 1 };
  }
  if (month === 0 && day <= 7) return { phase: "celebrate", year };

  if (override === "on" || override === "true" || override === "1") {
    return { phase: "countdown", target: Date.UTC(year + 1, 0, 1) - WINDHOEK_OFFSET_MS, year: year + 1 };
  }
  return null;
}

export function countdownParts(msLeft: number) {
  let s = Math.max(0, Math.floor(msLeft / 1000));
  const days = Math.floor(s / 86_400);
  s -= days * 86_400;
  const hours = Math.floor(s / 3_600);
  s -= hours * 3_600;
  const minutes = Math.floor(s / 60);
  return { days, hours, minutes, seconds: s - minutes * 60 };
}
