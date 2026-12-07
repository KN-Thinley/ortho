// Pure, optimistic routing rules for proxy.ts. Not a security boundary:
// RLS and the DAL (lib/dal/session.ts) enforce access from the database.

export type RouteClaims = {
  sub: string;
  isActive?: boolean;
  mustChangePassword?: boolean;
};

export type RouteDecision = "next" | { redirect: string };

const LOGIN = "/login";
const SIGN_OUT = "/auth/signout";
const CHANGE_PASSWORD = "/change-password";
const HOME = "/dashboard";

/**
 * @param path   request pathname (used for matching)
 * @param claims flags from the JWT; may be up to one token lifetime stale
 * @param search request query string, preserved in ?next=
 */
export function routeDecision(path: string, claims: RouteClaims | null, search = ""): RouteDecision {
  // Always reachable: it clears whatever session exists.
  if (path === SIGN_OUT) return "next";

  if (!claims) {
    if (path === LOGIN) return "next";
    if (path === "/" || path === CHANGE_PASSWORD) return { redirect: LOGIN };
    return { redirect: `${LOGIN}?next=${encodeURIComponent(path + search)}` };
  }

  if (claims.isActive === false) {
    return path === LOGIN ? "next" : { redirect: `${LOGIN}?reason=inactive` };
  }

  if (claims.mustChangePassword) {
    return path === CHANGE_PASSWORD ? "next" : { redirect: CHANGE_PASSWORD };
  }

  // /change-password stays reachable: the DAL may require it (stale claims)
  // and redirecting away from it here would loop.
  if (path === "/" || path === LOGIN) return { redirect: HOME };
  return "next";
}

/** Reads our flags from Supabase JWT claims (synced from profiles into app_metadata). */
export function toRouteClaims(claims: Record<string, unknown> | null | undefined): RouteClaims | null {
  if (!claims || typeof claims.sub !== "string") return null;
  const meta = (claims.app_metadata ?? {}) as Record<string, unknown>;
  return {
    sub: claims.sub,
    isActive: typeof meta.is_active === "boolean" ? meta.is_active : undefined,
    mustChangePassword: typeof meta.must_change_password === "boolean" ? meta.must_change_password : undefined,
  };
}
