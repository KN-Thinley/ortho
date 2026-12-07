import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { routeDecision, toRouteClaims } from "@/lib/auth/route-decision";
import { publicEnv } from "@/lib/env";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Refreshes the Supabase session cookie and makes optimistic redirects.
 * Authorization is enforced by RLS and the DAL, not here.
 */
export async function proxy(request: NextRequest) {
  const env = publicEnv();
  let response = NextResponse.next({ request });
  const cacheHeaders: Record<string, string> = {};

  const supabase = createServerClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        Object.assign(cacheHeaders, headers);
        for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
      },
    },
  });

  // getClaims() verifies the JWT and refreshes an expired session (via setAll).
  const { data } = await supabase.auth.getClaims();
  const decision = routeDecision(request.nextUrl.pathname, toRouteClaims(data?.claims), request.nextUrl.search);
  if (decision === "next") return response;

  // Carry refreshed auth cookies and no-cache headers over to the redirect.
  const redirect = NextResponse.redirect(new URL(decision.redirect, request.url));
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
  for (const [key, value] of Object.entries(cacheHeaders)) redirect.headers.set(key, value);
  return redirect;
}

export const config = {
  matcher: [
    // Everything except static assets, the public embed/search surface and the widget files.
    "/((?!_next/static|_next/image|favicon.ico|embed|api/search|widget\\.js|widget-demo\\.html|.*\\.(?:svg|png|jpg|jpeg|webp|ico|woff2?)$).*)",
  ],
};
