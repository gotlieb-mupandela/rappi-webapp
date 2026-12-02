/**
 * Creator affiliate links: rappisportshub.com/r/<slug>.
 * Shared rules for the link route, checkout and the admin form. Database side:
 * supabase/migrations/20261202120000_creator_affiliates.sql.
 */

/** Cookie that remembers which creator sent the shopper. Last click wins. */
export const CREATOR_COOKIE = "rsh_ref";
export const CREATOR_COOKIE_DAYS = 365;
/** Days after the sale (returns window) before a commission can be paid. Mirrors the SQL view. */
export const CREATOR_HOLD_DAYS = 14;
export const CREATOR_DEFAULT_RATE = 5;
export const CREATOR_MAX_RATE = 50;

const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?$/;

export function normalizeCreatorSlug(raw: unknown) {
  return String(raw ?? "").trim().toLowerCase();
}

/** Same rule as the creators_normalize trigger. */
export function isCreatorSlug(value: string) {
  return SLUG.test(value);
}

/** The creator slug in a Cookie header, or null. */
export function creatorSlugFromCookieHeader(header: string | null | undefined) {
  if (!header) return null;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() !== CREATOR_COOKIE) continue;
    let value = part.slice(eq + 1).trim();
    try {
      value = decodeURIComponent(value);
    } catch {
      return null;
    }
    const slug = normalizeCreatorSlug(value);
    return isCreatorSlug(slug) ? slug : null;
  }
  return null;
}

/**
 * Link previews (WhatsApp, Instagram, Facebook, X…) and crawlers fetch the link without a person
 * behind it. They still get redirected, but don't count as clicks.
 */
const BOT_UA =
  /bot|crawl|spider|slurp|preview|facebookexternalhit|facebookcatalog|meta-externalagent|whatsapp|telegram|discord|skype|embedly|vkshare|pinterest|linkedin|bitlybot|headless|lighthouse|curl|wget|python-requests|node-fetch|axios|go-http-client/i;

export function isBotUserAgent(ua: string | null | undefined) {
  return !ua || BOT_UA.test(ua);
}

/** The site origin in the browser (links shown to staff and creators). */
export function browserOrigin() {
  return typeof window === "undefined" ? "https://www.rappisportshub.com" : window.location.origin;
}

export function creatorLink(siteUrl: string, slug: string) {
  return `${siteUrl.replace(/\/+$/, "")}/r/${slug}`;
}

export function creatorCommission(base: number, rate: number) {
  return Math.round(Math.max(0, base) * rate) / 100;
}

export type CreatorCommissionStatus = "pending" | "approved" | "paid" | "void";
