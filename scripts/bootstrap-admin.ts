/**
 * Makes an account the first admin.
 *
 *   npx tsx scripts/bootstrap-admin.ts you@example.bt [--name "Your Name"]
 *
 * Reads NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from the
 * environment or .env.local. If the user doesn't exist yet it is created with
 * a random temporary password (printed once) that must be changed at first
 * sign-in. The service role key is never printed.
 */
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../lib/supabase/database.types";

function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i > -1 ? process.argv[i + 1] : undefined;
}

async function findUserIdByEmail(admin: ReturnType<typeof createClient<Database>>, email: string) {
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    const match = data.users.find((u) => u.email?.toLowerCase() === email);
    if (match) return match.id;
    if (data.users.length < 1000) return null;
  }
}

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email || !email.includes("@")) {
    console.error('Usage: npx tsx scripts/bootstrap-admin.ts you@example.bt [--name "Your Name"]');
    process.exit(1);
  }
  if (existsSync(".env.local") && !process.env.SUPABASE_SERVICE_ROLE_KEY) process.loadEnvFile(".env.local");

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    console.error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (e.g. in .env.local).");
    process.exit(1);
  }

  const name = (argValue("--name") ?? email.split("@")[0]).trim();
  if (name.length < 1 || name.length > 80) {
    console.error("--name must be 1–80 characters.");
    process.exit(1);
  }

  const admin = createClient<Database>(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

  let userId = await findUserIdByEmail(admin, email);
  let tempPassword: string | null = null;
  if (!userId) {
    tempPassword = randomBytes(12).toString("base64url");
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: tempPassword,
      email_confirm: true,
      user_metadata: { display_name: name },
    });
    if (error) throw error;
    userId = data.user.id;
  }

  // Upsert: accounts created before the migrations ran have no profile row yet.
  const { data: existing, error: readError } = await admin.from("profiles").select("id").eq("id", userId).maybeSingle();
  if (readError) throw readError;
  const { error: profileError } = existing
    ? await admin.from("profiles").update({ role: "admin", is_active: true }).eq("id", userId)
    : await admin.from("profiles").insert({ id: userId, display_name: name, role: "admin", is_active: true });
  if (profileError) throw profileError;

  const { data: dialects, error: dialectError } = await admin.from("dialects").select("id").eq("is_active", true);
  if (dialectError) throw dialectError;
  const { error: assignError } = await admin
    .from("contributor_dialects")
    .upsert(dialects.map((d) => ({ user_id: userId, dialect_id: d.id })), { ignoreDuplicates: true });
  if (assignError) throw assignError;

  console.log(`✓ ${email} is an admin.`);
  if (tempPassword) {
    console.log(`  Temporary password (shown once): ${tempPassword}`);
    console.log("  You'll be asked to choose your own password at first sign-in.");
  }
}

main().catch((error: unknown) => {
  console.error("Bootstrap failed:", error instanceof Error ? error.message : error);
  process.exit(1);
});
