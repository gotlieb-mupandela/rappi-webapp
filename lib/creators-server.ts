import "server-only";

import { creatorSlugFromCookieHeader, isCreatorSlug, normalizeCreatorSlug } from "@/lib/creators";
import { createAdminClient } from "@/lib/supabase/admin";

export type ActiveCreator = { id: string; slug: string; email: string };

export async function findActiveCreator(rawSlug: unknown): Promise<ActiveCreator | null> {
  const slug = normalizeCreatorSlug(rawSlug);
  if (!isCreatorSlug(slug)) return null;
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("creators")
    .select("id, slug, email")
    .eq("slug", slug)
    .eq("active", true)
    .maybeSingle();
  if (error) {
    console.error("creator lookup", error.message);
    return null;
  }
  return data ?? null;
}

/**
 * The creator to credit for a checkout, from the link cookie. Null when there is none, the creator
 * is switched off, or the buyer is the creator. The database checks the buyer again when it
 * records the commission.
 */
export async function checkoutCreator(
  req: Request,
  buyerEmails: (string | null | undefined)[],
): Promise<{ id: string; slug: string } | null> {
  const slug = creatorSlugFromCookieHeader(req.headers.get("cookie"));
  if (!slug) return null;
  try {
    const creator = await findActiveCreator(slug);
    if (!creator) return null;
    const own = buyerEmails.some((e) => e && e.trim().toLowerCase() === creator.email);
    return own ? null : { id: creator.id, slug: creator.slug };
  } catch (err) {
    // Never block a sale over the affiliate lookup.
    console.error("checkout creator", err);
    return null;
  }
}

export async function recordCreatorClick(creatorId: string) {
  const admin = createAdminClient();
  const { error } = await admin.from("creator_clicks").insert({ creator_id: creatorId });
  if (error) console.error("creator click", error.message);
}
