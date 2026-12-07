import "server-only";
import { createClient } from "@supabase/supabase-js";
import { serverEnv } from "@/lib/env.server";
import type { Database } from "./database.types";

/**
 * Service-role client: BYPASSES RLS. Only for auth.admin.*, the rate limiter,
 * signing public audio URLs and bootstrap. Never use it for user-scoped reads,
 * and always check authorization (requireAdmin) before calling it.
 */
export function createAdminClient() {
  const env = serverEnv();
  return createClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
