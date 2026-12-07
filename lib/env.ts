import { z } from "zod";

const origin = z
  .string()
  .regex(/^https?:\/\/[^/\s]+$/, "must be an origin like https://example.org (no path)");

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
  NEXT_PUBLIC_SITE_URL: z.url(),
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

export const parsePublicEnv = (raw: RawEnv): PublicEnv => parse(publicSchema, raw);
export const parseServerEnv = (raw: RawEnv): ServerEnv => parse(serverSchema, raw);

/**
 * Public env for both server and client code. Each NEXT_PUBLIC_ variable is
 * referenced literally so Next.js can inline it into the client bundle.
 */
export function publicEnv(): PublicEnv {
  return parsePublicEnv({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  });
}
