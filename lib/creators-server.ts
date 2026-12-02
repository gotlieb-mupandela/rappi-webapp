import "server-only";

import { creatorSlugFromCookieHeader, isCreatorSlug, normalizeCreatorSlug } from "@/lib/creators";
import { createAdminClient } from "@/lib/supabase/admin";

export type ActiveCreator = { id: string; slug: string; email: string };

/**
 * The active creator for a link name. Old names (before a rename) still find the same creator,
 * so links already shared keep working. Returns the creator's current name.
 */
export async function findActiveCreator(rawSlug: unknown): Promise<ActiveCreator | null> {
  const slug = normalizeCreatorSlug(rawSlug);
  if (!isCreatorSlug(slug)) return null;
  const admin = createAdminClient();
  const { data, error } = await admin.from("creators").select("id, slug, email, active").eq("slug", slug).maybeSingle();
  if (error) {
    console.error("creator lookup", error.message);
    return null;
  }
  let creator = data;
  if (!creator) {
    const { data: old, error: oldError } = await admin
      .from("creator_old_slugs")
      .select("creator_id")
      .eq("slug", slug)
      .maybeSingle();
    if (oldError) console.error("creator old link lookup", oldError.message);
    if (!old) return null;
    const { data: current } = await admin
      .from("creators")
      .select("id, slug, email, active")
      .eq("id", old.creator_id)
      .maybeSingle();
    creator = current;
  }
  if (!creator?.active) return null;
  return { id: creator.id, slug: creator.slug, email: creator.email };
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
