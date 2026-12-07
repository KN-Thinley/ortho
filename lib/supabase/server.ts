import "server-only";
import { createServerClient } from "@supabase/ssr";
import { io } from "next/cache";
import { cookies } from "next/headers";
import { publicEnv } from "@/lib/env";
import type { Database } from "./database.types";

/**
 * Per-request Supabase client acting as the signed-in user (RLS applies).
 * Create a new one for every request; never share it.
 */
export async function createClient() {
  const env = publicEnv();
  const cookieStore = await cookies();
  // Supabase reads Date.now() (token expiry) and goes to the network. With
  // per-link prefetching, cookies() is available during prefetch, so mark the
  // rest as request-time IO: suspends in prerenders, resolves at once otherwise.
  await io();

  return createServerClient<Database>(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Server Components can't set cookies. proxy.ts refreshes the
          // session on every request, so this write can be skipped safely.
        }
      },
    },
  });
}
