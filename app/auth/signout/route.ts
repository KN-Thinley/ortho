import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

const REASONS = new Set(["inactive", "password-changed"]);

/**
 * Clears the session, then shows /login. Server Components can't write
 * cookies, so the DAL redirects here when a session exists but the database
 * no longer allows it (e.g. deactivated while signed in). Signing someone out
 * is harmless, so GET is acceptable here.
 */
async function handle(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const reason = request.nextUrl.searchParams.get("reason");
  const target = new URL("/login", request.url);
  if (reason && REASONS.has(reason)) target.searchParams.set("reason", reason);
  const response = NextResponse.redirect(target, { status: 303 });
  // Drop words kept in this browser before they were saved (lib/entries/drafts.ts):
  // they belong to the account that just left, e.g. on a shared computer.
  response.headers.set("Clear-Site-Data", '"storage"');
  return response;
}

export const GET = handle;
export const POST = handle;
