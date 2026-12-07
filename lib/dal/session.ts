import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { authorize, toSessionUser, type Requirement, type SessionUser } from "@/lib/auth/session-core";

export type { SessionUser } from "@/lib/auth/session-core";

/**
 * The signed-in user, read once per request. Verifies the JWT (getClaims)
 * and reads the profile through RLS, so an inactive user's profile is
 * invisible and they come back as null.
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const supabase = await createClient();
  const { data: claimsData, error } = await supabase.auth.getClaims();
  if (error || !claimsData?.claims.sub) return null;

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, display_name, role, is_active, must_change_password, contributor_dialects(dialect_id)")
    .eq("id", claimsData.claims.sub)
    .maybeSingle();
  if (!profile) return null;

  return toSessionUser(claimsData.claims.email ?? "", profile);
});

async function requireRole(need: Requirement): Promise<SessionUser> {
  const user = await getCurrentUser();
  switch (authorize(user, need)) {
    case "ok":
      return user!;
    case "login":
      // proxy.ts already sent session-less visitors to /login, so reaching here
      // means a session whose profile is inactive (RLS hides it). Clear the
      // session first, or proxy.ts would bounce /login straight back here.
      redirect("/auth/signout?reason=inactive");
    case "change_password":
      redirect("/change-password");
    case "not_found":
      notFound();
  }
}

/** Signed-in, active user who has set their own password. */
export const requireUser = () => requireRole("user");
/** Active admin; anyone else gets a 404 so admin routes aren't discoverable. */
export const requireAdmin = () => requireRole("admin");
