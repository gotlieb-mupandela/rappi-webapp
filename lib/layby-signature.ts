import { LAYBY_TERMS_VERSION } from "@/lib/layby-terms";

/** What the browser sends when the customer signs the Layby Agreement. */
export type LaybySignatureInput = {
  /** Full name typed by the customer, as their signature. */
  name: string;
  /** The drawn signature, a PNG data URL from the signature pad. */
  image: string;
  /** LAYBY_TERMS_VERSION the customer read and signed. */
  termsVersion: string;
};

export const SIGNATURE_IMAGE_PREFIX = "data:image/png;base64,";
/** About 90 KB of PNG. A pad signature is usually 5–30 KB. */
const MAX_IMAGE_CHARS = 120_000;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** "Anna Shikongo" style: at least two words, letters (any language), spaces, hyphens, apostrophes and dots. */
export function validSignatureName(raw: string) {
  const name = raw.replace(/\s+/g, " ").trim();
  if (name.length < 3 || name.length > 80) return false;
  if (!/^[\p{L}][\p{L}\p{M}'’.\- ]*$/u.test(name)) return false;
  return name.split(" ").filter((w) => /\p{L}/u.test(w)).length >= 2;
}

function base64Head(b64: string, bytes: number) {
  const chunk = b64.slice(0, Math.ceil(bytes / 3) * 4);
  try {
    return Uint8Array.from(atob(chunk), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

export type ParsedLaybySignature =
  | { ok: true; value: LaybySignatureInput }
  | { ok: false; error: string };

/** Server-side check of a signature sent with a layby deposit. */
export function parseLaybySignature(raw: unknown): ParsedLaybySignature {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Please sign the layby agreement to continue." };
  const r = raw as Record<string, unknown>;
  const name = String(r.name ?? "").replace(/\s+/g, " ").trim();
  const image = String(r.image ?? "");
  const termsVersion = String(r.termsVersion ?? "");
  if (!validSignatureName(name)) return { ok: false, error: "Type your full name (first and last name) to sign." };
  if (!image.startsWith(SIGNATURE_IMAGE_PREFIX) || image.length > MAX_IMAGE_CHARS) {
    return { ok: false, error: "Please draw your signature again." };
  }
  const b64 = image.slice(SIGNATURE_IMAGE_PREFIX.length);
  if (b64.length < 200 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return { ok: false, error: "Please draw your signature again." };
  const head = base64Head(b64, PNG_MAGIC.length);
  if (!head || PNG_MAGIC.some((byte, i) => head[i] !== byte)) return { ok: false, error: "Please draw your signature again." };
  if (termsVersion !== LAYBY_TERMS_VERSION) {
    return { ok: false, error: "The layby terms have been updated. Please read and sign them again." };
  }
  return { ok: true, value: { name, image, termsVersion } };
}
