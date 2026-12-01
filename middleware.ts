import { NextResponse, type NextRequest } from "next/server";
import { fixedSlugRedirect } from "@/lib/slug-redirects";
import { updateSession } from "@/lib/supabase/middleware";

/**
 * Runs only where it has work to do (see matcher): the admin sign-in check and
 * the retired-slug 308s. Every other request skips middleware entirely, so it
 * costs no Edge invocation and the page can be served from the ISR / CDN cache.
 * The CSP and other security headers are static, from next.config.ts.
 */
export async function middleware(request: NextRequest) {
  const target = fixedSlugRedirect(request.nextUrl.pathname, request.nextUrl.searchParams);
  if (target) {
    const url = request.nextUrl.clone();
    const splitAt = target.indexOf("?");
    // Path and search come only from the fixed table target.
    url.pathname = splitAt === -1 ? target : target.slice(0, splitAt);
    url.search = splitAt === -1 ? "" : target.slice(splitAt);
    return NextResponse.redirect(url, 308);
  }

  return updateSession(request);
}

export const config = {
  matcher: [
    "/admin/:path*",
    // Sources in lib/slug-redirects.ts (scripts/check-slug-aliases.ts checks they stay covered).
    "/shop/joma-flow",
    "/category/joma-flow",
    "/shop/shoes",
    "/shop/kids",
    "/shop/men",
  ],
};
