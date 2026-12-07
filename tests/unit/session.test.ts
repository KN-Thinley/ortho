import { describe, expect, it } from "vitest";
import { authorize, toSessionUser, type SessionUser } from "@/lib/auth/session-core";

const base: SessionUser = {
  id: "u1",
  email: "a@x.bt",
  displayName: "A",
  role: "contributor",
  isActive: true,
  mustChangePassword: false,
  dialectIds: [1],
};

describe("authorize", () => {
  it("sends anonymous users to login", () => {
    expect(authorize(null, "user")).toBe("login");
    expect(authorize(null, "admin")).toBe("login");
  });
  it("treats inactive users as signed out", () => {
    expect(authorize({ ...base, isActive: false }, "user")).toBe("login");
  });
  it("forces a password change before anything else", () => {
    expect(authorize({ ...base, mustChangePassword: true }, "user")).toBe("change_password");
    expect(authorize({ ...base, role: "admin", mustChangePassword: true }, "admin")).toBe("change_password");
  });
  it("hides admin areas from contributors", () => {
    expect(authorize(base, "admin")).toBe("not_found");
  });
  it("allows the right users", () => {
    expect(authorize(base, "user")).toBe("ok");
    expect(authorize({ ...base, role: "admin" }, "admin")).toBe("ok");
  });
});

describe("toSessionUser", () => {
  it("maps a profile row and dialect rows", () => {
    expect(
      toSessionUser("a@x.bt", {
        id: "u1",
        display_name: "A",
        role: "contributor",
        is_active: true,
        must_change_password: false,
        contributor_dialects: [{ dialect_id: 1 }, { dialect_id: 3 }],
      }),
    ).toEqual({ ...base, dialectIds: [1, 3] });
  });
});
