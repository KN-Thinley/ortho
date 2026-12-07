// Pure, optimistic routing rules for proxy.ts. Not a security boundary:
// RLS and the DAL (lib/dal/session.ts) enforce access from the database.

export type RouteClaims = {
  sub: string;
  isActive?: boolean;
  mustChangePassword?: boolean;
};

export type RouteDecision = "next" | { redirect: string };

const LOGIN = "/login";
const CHANGE_PASSWORD = "/change-password";
const HOME = "/dashboard";

export function routeDecision(path: string, claims: RouteClaims | null): RouteDecision {
  if (!claims) {
    if (path === LOGIN) return "next";
    if (path === "/" || path === CHANGE_PASSWORD) return { redirect: LOGIN };
    return { redirect: `${LOGIN}?next=${encodeURIComponent(path)}` };
  }

  if (claims.isActive === false) {
    return path === LOGIN ? "next" : { redirect: `${LOGIN}?reason=inactive` };
  }

  if (claims.mustChangePassword) {
    return path === CHANGE_PASSWORD ? "next" : { redirect: CHANGE_PASSWORD };
  }

  if (path === "/" || path === LOGIN || path === CHANGE_PASSWORD) return { redirect: HOME };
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
