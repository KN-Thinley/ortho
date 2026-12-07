import { execSync } from "node:child_process";
import { defineConfig, devices } from "@playwright/test";

/**
 * E2E runs against the LOCAL Supabase stack (`supabase start`). Keys are read
 * from `supabase status` at startup and passed to the dev server through the
 * environment; they are never written to disk or printed.
 */
function localSupabaseEnv(): Record<string, string> {
  if (process.env.E2E_USE_PROCESS_ENV) return {};
  const status = JSON.parse(execSync("npx --no-install supabase status -o json", { stdio: ["ignore", "pipe", "ignore"] }).toString());
  return {
    NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY ?? status.ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: status.SECRET_KEY ?? status.SERVICE_ROLE_KEY,
    NEXT_PUBLIC_SITE_URL: "http://localhost:3100",
    EMBED_ALLOWED_ORIGINS: "",
  };
}

const env = localSupabaseEnv();
Object.assign(process.env, env); // for tests' admin helpers

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  retries: 0,
  reporter: "list",
  use: { baseURL: "http://localhost:3100", trace: "retain-on-failure" },
  projects: [
    { name: "mobile", use: { ...devices["iPhone 13"], browserName: "chromium" } },
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
  ],
  webServer: {
    command: "npx --no-install next dev -p 3100",
    url: "http://localhost:3100/login",
    reuseExistingServer: false,
    timeout: 120_000,
    env,
  },
});
