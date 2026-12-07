import { describe, expect, it } from "vitest";
import { changePasswordSchema, loginSchema, safeNextPath } from "@/lib/auth/schemas";

describe("safeNextPath", () => {
  it.each([
    ["/entries/new", "/entries/new"],
    ["/search?q=a", "/search?q=a"],
    [null, "/dashboard"],
    ["", "/dashboard"],
    ["https://evil.example", "/dashboard"],
    ["//evil.example", "/dashboard"],
    ["/\\evil.example", "/dashboard"],
    ["javascript:alert(1)", "/dashboard"],
    ["/login", "/dashboard"],
    ["/change-password", "/dashboard"],
    ["/\t/evil.example", "/dashboard"], // browsers strip tab/CR/LF → //evil.example
    ["/\n/evil.example", "/dashboard"],
    ["/%09/evil.example", "/%09/evil.example"], // percent-encoded stays a same-origin path
    ["/dashboard?dialect=3#top", "/dashboard?dialect=3#top"],
  ])("%j → %s", (input, expected) => {
    expect(safeNextPath(input)).toBe(expected);
  });
});

describe("loginSchema", () => {
  it("normalizes the email", () => {
    expect(loginSchema.parse({ email: "  Pema@Example.BT ", password: "x" }).email).toBe("pema@example.bt");
  });
  it("requires both fields", () => {
    const r = loginSchema.safeParse({ email: "", password: "" });
    expect(r.success).toBe(false);
  });
});

describe("changePasswordSchema", () => {
  it("accepts a matching password of 10+ characters", () => {
    expect(changePasswordSchema.safeParse({ password: "correct horse", confirm: "correct horse" }).success).toBe(true);
  });
  it("rejects short passwords", () => {
    expect(changePasswordSchema.safeParse({ password: "short", confirm: "short" }).success).toBe(false);
  });
  it("rejects a mismatch on the confirm field", () => {
    const r = changePasswordSchema.safeParse({ password: "correct horse", confirm: "correct horse!" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0].path).toEqual(["confirm"]);
  });
  it("rejects passwords over 72 bytes (bcrypt limit)", () => {
    const long = "ཀ".repeat(25); // 75 bytes in UTF-8
    expect(changePasswordSchema.safeParse({ password: long, confirm: long }).success).toBe(false);
  });
});
