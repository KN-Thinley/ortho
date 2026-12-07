import { describe, expect, it } from "vitest";
import { routeDecision, toRouteClaims, type RouteClaims } from "@/lib/auth/route-decision";

const ok: RouteClaims = { sub: "u1", isActive: true, mustChangePassword: false };

describe("routeDecision", () => {
  it("sends signed-out users to /login, remembering where they were going", () => {
    expect(routeDecision("/entries/new", null)).toEqual({ redirect: "/login?next=%2Fentries%2Fnew" });
    expect(routeDecision("/", null)).toEqual({ redirect: "/login" });
  });

  it("lets signed-out users reach /login", () => {
    expect(routeDecision("/login", null)).toBe("next");
  });

  it("sends signed-out users away from /change-password", () => {
    expect(routeDecision("/change-password", null)).toEqual({ redirect: "/login" });
  });

  it("sends inactive users to /login with a reason, and lets them stay there", () => {
    const inactive = { ...ok, isActive: false };
    expect(routeDecision("/dashboard", inactive)).toEqual({ redirect: "/login?reason=inactive" });
    expect(routeDecision("/login", inactive)).toBe("next");
  });

  it("forces a password change", () => {
    const must = { ...ok, mustChangePassword: true };
    expect(routeDecision("/dashboard", must)).toEqual({ redirect: "/change-password" });
    expect(routeDecision("/admin/users", must)).toEqual({ redirect: "/change-password" });
    expect(routeDecision("/login", must)).toEqual({ redirect: "/change-password" });
    expect(routeDecision("/change-password", must)).toBe("next");
  });

  it("sends signed-in users from / and /login to the dashboard", () => {
    expect(routeDecision("/", ok)).toEqual({ redirect: "/dashboard" });
    expect(routeDecision("/login", ok)).toEqual({ redirect: "/dashboard" });
  });

  it("lets signed-in users reach /change-password even if claims say no change is needed (claims can be stale)", () => {
    expect(routeDecision("/change-password", ok)).toBe("next");
  });

  it("keeps the query string in ?next=", () => {
    expect(routeDecision("/dashboard", null, "?dialect=3")).toEqual({
      redirect: "/login?next=%2Fdashboard%3Fdialect%3D3",
    });
  });

  it("lets anyone reach the sign-out handler", () => {
    expect(routeDecision("/auth/signout", null)).toBe("next");
    expect(routeDecision("/auth/signout", { ...ok, mustChangePassword: true })).toBe("next");
    expect(routeDecision("/auth/signout", { ...ok, isActive: false })).toBe("next");
  });

  it("lets signed-in users through elsewhere (admin checks happen in the DAL)", () => {
    expect(routeDecision("/dashboard", ok)).toBe("next");
    expect(routeDecision("/admin/users", ok)).toBe("next");
  });

  it("treats missing claim flags as permissive (the DAL re-checks the database)", () => {
    expect(routeDecision("/dashboard", { sub: "u1" })).toBe("next");
  });
});

describe("toRouteClaims", () => {
  it("reads flags from app_metadata", () => {
    expect(
      toRouteClaims({ sub: "u1", app_metadata: { is_active: false, must_change_password: true, app_role: "admin" } }),
    ).toEqual({ sub: "u1", isActive: false, mustChangePassword: true });
  });
  it("returns null without a subject", () => {
    expect(toRouteClaims(null)).toBeNull();
    expect(toRouteClaims({ role: "anon" })).toBeNull();
  });
  it("ignores non-boolean flags", () => {
    expect(toRouteClaims({ sub: "u1", app_metadata: { is_active: "yes" } })).toEqual({
      sub: "u1",
      isActive: undefined,
      mustChangePassword: undefined,
    });
  });
});
