import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Page } from "@playwright/test";
import type { Database } from "../../lib/supabase/database.types";

export function adminClient() {
  return createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export type TestUser = { id: string; email: string; password: string; name: string };

/** Creates a contributor (or admin) with a temporary password, like the admin UI will. */
export async function createTestUser(opts: { role?: "admin" | "contributor"; name?: string } = {}): Promise<TestUser> {
  const admin = adminClient();
  const email = `e2e-${randomUUID().slice(0, 8)}@local.test`;
  const password = `temp-${randomUUID()}`;
  const name = opts.name ?? "Test Contributor";
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: name },
  });
  if (error) throw error;
  if (opts.role === "admin") {
    const { error: roleError } = await admin.from("profiles").update({ role: "admin" }).eq("id", data.user.id);
    if (roleError) throw roleError;
  }
  return { id: data.user.id, email, password, name };
}

export async function deleteTestUser(user: TestUser | undefined) {
  if (user) await adminClient().auth.admin.deleteUser(user.id);
}

/** Waits until React has hydrated the login form (so submits go through the action, not a full post). */
export async function gotoLogin(page: Page, path = "/login") {
  await page.goto(path);
  await page.waitForFunction(() =>
    Object.keys(document.querySelector("input[name=email]") ?? {}).some((k) => k.startsWith("__react")),
  );
}

export async function signIn(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}
