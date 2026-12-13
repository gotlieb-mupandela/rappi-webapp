import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/lib/database.types";

/** Admin-only sign-in check; middleware.ts only routes /admin here. */
export async function updateSession(request: NextRequest) {
  const newResponse = () => NextResponse.next({ request });

  const redirectTo = (location: URL, from: NextResponse) => {
    const redirect = NextResponse.redirect(location);
    from.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  };

  const path = request.nextUrl.pathname;
  const isAdminRoute = path.startsWith("/admin");

  // Anonymous storefront / account / API: skip auth round-trip (saves Edge + latency).
  if (!isAdminRoute) {
    return newResponse();
  }

  let supabaseResponse = newResponse();

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    return new NextResponse("Admin sign-in is unavailable.", {
      status: 503,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const supabase = createServerClient<Database>(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        supabaseResponse = newResponse();
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options),
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const isAdminLogin = path === "/admin/login";

  if (isAdminLogin) {
    if (user) {
      const { data: isAdmin } = await supabase.rpc("is_admin");
      if (isAdmin) {
        return redirectTo(new URL("/admin", request.url), supabaseResponse);
      }
    }
    return supabaseResponse;
  }

  if (!user) {
    return redirectTo(new URL("/admin/login", request.url), supabaseResponse);
  }

  const { data: isAdmin } = await supabase.rpc("is_admin");
  if (!isAdmin) {
    return redirectTo(new URL("/admin/login?error=forbidden", request.url), supabaseResponse);
  }

  return supabaseResponse;
}
