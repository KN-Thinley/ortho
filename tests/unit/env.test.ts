import { describe, expect, it } from "vitest";
import { parsePublicEnv, parseServerEnv } from "@/lib/env";

const pub = {
  NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:55321",
  NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_publishable_x",
  NEXT_PUBLIC_SITE_URL: "http://localhost:3000",
};

describe("env parsing", () => {
  it("accepts a complete public env", () => {
    expect(parsePublicEnv(pub).NEXT_PUBLIC_SUPABASE_URL).toBe("http://127.0.0.1:55321");
  });

  it("names the missing variable without echoing values", () => {
    expect(() => parsePublicEnv({ ...pub, NEXT_PUBLIC_SUPABASE_URL: undefined })).toThrow(
      /NEXT_PUBLIC_SUPABASE_URL/,
    );
  });

  it("splits EMBED_ALLOWED_ORIGINS into a list and rejects non-origins", () => {
    const env = parseServerEnv({
      ...pub,
      SUPABASE_SERVICE_ROLE_KEY: "secret-value",
      EMBED_ALLOWED_ORIGINS: "https://a.bt, https://b.example.org",
    });
    expect(env.EMBED_ALLOWED_ORIGINS).toEqual(["https://a.bt", "https://b.example.org"]);
    expect(() =>
      parseServerEnv({ ...pub, SUPABASE_SERVICE_ROLE_KEY: "s", EMBED_ALLOWED_ORIGINS: "a.bt/path" }),
    ).toThrow(/EMBED_ALLOWED_ORIGINS/);
  });

  it("rejects non-http(s) URLs", () => {
    expect(() => parsePublicEnv({ ...pub, NEXT_PUBLIC_SITE_URL: "localhost:3000" })).toThrow(/NEXT_PUBLIC_SITE_URL/);
    expect(() => parsePublicEnv({ ...pub, NEXT_PUBLIC_SUPABASE_URL: "javascript:alert(1)" })).toThrow(
      /NEXT_PUBLIC_SUPABASE_URL/,
    );
  });

  it("strips a trailing slash from NEXT_PUBLIC_SITE_URL", () => {
    expect(parsePublicEnv({ ...pub, NEXT_PUBLIC_SITE_URL: "https://x.bt/" }).NEXT_PUBLIC_SITE_URL).toBe("https://x.bt");
  });

  it("accepts a trailing slash on embed origins and rejects CSP injection and plain http", () => {
    const base = { ...pub, SUPABASE_SERVICE_ROLE_KEY: "s" };
    expect(parseServerEnv({ ...base, EMBED_ALLOWED_ORIGINS: "https://a.bt/" }).EMBED_ALLOWED_ORIGINS).toEqual([
      "https://a.bt",
    ]);
    expect(() => parseServerEnv({ ...base, EMBED_ALLOWED_ORIGINS: "https://a.bt;script-src *" })).toThrow(
      /EMBED_ALLOWED_ORIGINS/,
    );
    expect(() => parseServerEnv({ ...base, EMBED_ALLOWED_ORIGINS: "http://a.bt" })).toThrow(/EMBED_ALLOWED_ORIGINS/);
    expect(
      parseServerEnv({ ...base, EMBED_ALLOWED_ORIGINS: "http://localhost:5173" }).EMBED_ALLOWED_ORIGINS,
    ).toEqual(["http://localhost:5173"]);
  });

  it("defaults EMBED_ALLOWED_ORIGINS to an empty list", () => {
    expect(parseServerEnv({ ...pub, SUPABASE_SERVICE_ROLE_KEY: "s" }).EMBED_ALLOWED_ORIGINS).toEqual([]);
  });

  it("never includes the secret in error messages", () => {
    // Invalid secret (empty is fine to provoke) alongside a bad URL: message must not echo values.
    const run = () =>
      parseServerEnv({ ...pub, NEXT_PUBLIC_SUPABASE_URL: "TOPSECRET-not-a-url", SUPABASE_SERVICE_ROLE_KEY: "" });
    expect(run).toThrow(/NEXT_PUBLIC_SUPABASE_URL/);
    expect(run).not.toThrow(/TOPSECRET/);
  });
});
