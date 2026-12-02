import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/auth/session";
import { CREATOR_COOKIE, CREATOR_COOKIE_DAYS, isBotUserAgent } from "@/lib/creators";
import { findActiveCreator, recordCreatorClick } from "@/lib/creators-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Creator link: /r/<slug>[?to=/product/...]. Remembers the creator for 30 days (last click wins)
 * and sends the shopper on. An unknown or switched-off creator still lands on the site, without
 * the cookie, so old links in bios never break.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  const to = safeNextPath(req.nextUrl.searchParams.get("to"), "/");
  // Don't loop back into another creator link.
  const target = to.startsWith("/r/") ? "/" : to;
  // Relative Location: the browser stays on the exact host that received the cookie
  // (www or bare domain, any preview URL).
  const res = new NextResponse(null, { status: 307, headers: { Location: target } });
  res.headers.set("Cache-Control", "private, no-store");
  res.headers.set("X-Robots-Tag", "noindex");

  let creator = null;
  try {
    creator = await findActiveCreator(slug);
  } catch (err) {
    console.error("creator link", err);
  }
  if (!creator) return res;

  const repeat = req.cookies.get(CREATOR_COOKIE)?.value === creator.slug;
  res.cookies.set(CREATOR_COOKIE, creator.slug, {
    maxAge: CREATOR_COOKIE_DAYS * 24 * 60 * 60,
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: req.nextUrl.protocol === "https:",
  });

  // Count people, not link previews or the same person tapping the link again.
  if (!repeat && !isBotUserAgent(req.headers.get("user-agent"))) {
    await recordCreatorClick(creator.id).catch((err) => console.error("creator click", err));
  }
  return res;
}
