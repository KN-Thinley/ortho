import { z } from "zod";

const httpUrl = z.url({ protocol: /^https?$/ });
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** An exact https origin (http allowed only for localhost), as used in CSP frame-ancestors. */
const origin = z.string().transform((raw, ctx) => {
  const candidate = raw.replace(/\/$/, "");
  let url: URL | null = null;
  try {
    url = new URL(candidate);
  } catch {
    // reported below
  }
  const httpsOrLocal = url && (url.protocol === "https:" || (url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname)));
  if (!url || !httpsOrLocal || url.origin !== candidate) {
    ctx.addIssue({ code: "custom", message: "must be an https origin like https://example.org (no path)" });
    return z.NEVER;
  }
  return url.origin;
});

const KEY_MISSING = "set NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (or the legacy NEXT_PUBLIC_SUPABASE_ANON_KEY)";

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: httpUrl,
  /** Publishable (anon) key, from either variable name. */
  supabaseKey: z.string({ error: KEY_MISSING }).min(1, KEY_MISSING),
  NEXT_PUBLIC_SITE_URL: httpUrl.transform((v) => v.replace(/\/+$/, "")),
});

const serverSchema = publicSchema.extend({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  EMBED_ALLOWED_ORIGINS: z
    .string()
    .optional()
    .transform((v) =>
      (v ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    )
    .pipe(z.array(origin)),
});

export type PublicEnv = z.infer<typeof publicSchema>;
export type ServerEnv = z.infer<typeof serverSchema>;

type RawEnv = Record<string, string | undefined>;

function parse<S extends z.ZodType>(schema: S, raw: RawEnv): z.infer<S> {
  const result = schema.safeParse(raw);
  if (!result.success) {
    // Report variable names and rules only; never echo values (they may be secrets).
    const problems = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment variables: ${problems}`);
  }
  return result.data;
}

/** Resolves aliases and defaults before validation. */
function withDefaults(raw: RawEnv): RawEnv & { supabaseKey?: string } {
  const vercelHost = raw.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL;
  return {
    ...raw,
    supabaseKey: raw.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || raw.NEXT_PUBLIC_SUPABASE_ANON_KEY || undefined,
    // Fall back to localhost only outside production, so a misconfigured
    // deploy fails fast instead of handing out localhost embed URLs.
    NEXT_PUBLIC_SITE_URL:
      raw.NEXT_PUBLIC_SITE_URL ||
      (vercelHost ? `https://${vercelHost}` : raw.NODE_ENV === "production" ? undefined : "http://localhost:3000"),
  };
}

export const parsePublicEnv = (raw: RawEnv): PublicEnv => parse(publicSchema, withDefaults(raw));
export const parseServerEnv = (raw: RawEnv): ServerEnv => parse(serverSchema, withDefaults(raw));

/**
 * Public env for both server and client code. Each NEXT_PUBLIC_ variable is
 * referenced literally so Next.js can inline it into the client bundle.
 */
export function publicEnv(): PublicEnv {
  return parsePublicEnv({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL: process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL,
    NODE_ENV: process.env.NODE_ENV,
  });
}
