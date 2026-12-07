import { describe, expect, it } from "vitest";
import { createUserSchema, updateUserSchema } from "@/lib/admin/schemas";
import { generateTempPassword, TEMP_PASSWORD_ALPHABET } from "@/lib/admin/temp-password";
import { MIN_PASSWORD } from "@/lib/auth/password-rules";

describe("generateTempPassword", () => {
  it("is three groups of four unambiguous characters", () => {
    const pw = generateTempPassword();
    expect(pw).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
    expect(pw.length).toBeGreaterThanOrEqual(MIN_PASSWORD);
    for (const ch of pw.replaceAll("-", "")) expect(TEMP_PASSWORD_ALPHABET).toContain(ch);
  });

  it("never uses look-alike characters", () => {
    for (const ch of ["0", "o", "1", "l", "i"]) expect(TEMP_PASSWORD_ALPHABET).not.toContain(ch);
  });

  it("does not repeat", () => {
    const seen = new Set(Array.from({ length: 500 }, generateTempPassword));
    expect(seen.size).toBe(500);
  });

  it("uses every alphabet character with roughly even frequency (no modulo bias)", () => {
    const counts = new Map<string, number>();
    for (let i = 0; i < 4000; i++)
      for (const ch of generateTempPassword().replaceAll("-", "")) counts.set(ch, (counts.get(ch) ?? 0) + 1);
    const expected = (4000 * 12) / TEMP_PASSWORD_ALPHABET.length;
    expect(counts.size).toBe(TEMP_PASSWORD_ALPHABET.length);
    for (const n of counts.values()) expect(Math.abs(n - expected) / expected).toBeLessThan(0.15);
  });
});

function form(entries: [string, string][]) {
  const fd = new FormData();
  for (const [k, v] of entries) fd.append(k, v);
  return fd;
}

describe("createUserSchema", () => {
  it("parses FormData including repeated dialect ids", () => {
    const fd = form([
      ["displayName", "  Tshering Yangzom "],
      ["email", " Tshering@Example.BT "],
      ["role", "contributor"],
      ["dialectIds", "1"],
      ["dialectIds", "3"],
    ]);
    expect(createUserSchema.parse({ ...Object.fromEntries(fd), dialectIds: fd.getAll("dialectIds") })).toEqual({
      displayName: "Tshering Yangzom",
      email: "tshering@example.bt",
      role: "contributor",
      dialectIds: [1, 3],
    });
  });

  it("defaults dialects to none and rejects bad input", () => {
    expect(createUserSchema.parse({ displayName: "A", email: "a@b.bt", role: "admin" }).dialectIds).toEqual([]);
    const bad = createUserSchema.safeParse({ displayName: " ", email: "nope", role: "owner", dialectIds: ["x"] });
    expect(bad.success).toBe(false);
    expect(Object.keys(bad.error!.flatten().fieldErrors).sort()).toEqual(["dialectIds", "displayName", "email", "role"]);
  });

  it("de-duplicates dialect ids", () => {
    expect(
      createUserSchema.parse({ displayName: "A", email: "a@b.bt", role: "contributor", dialectIds: ["2", "2"] })
        .dialectIds,
    ).toEqual([2]);
  });
});

describe("updateUserSchema", () => {
  it("requires a uuid", () => {
    expect(
      updateUserSchema.safeParse({ userId: "nope", displayName: "A", role: "contributor", dialectIds: [] }).success,
    ).toBe(false);
  });
  it("rejects dialect ids outside smallint range as a field error", () => {
    const r = createUserSchema.safeParse({ displayName: "A", email: "a@x.bt", role: "contributor", dialectIds: ["40000"] });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].path[0]).toBe("dialectIds");
  });
});
