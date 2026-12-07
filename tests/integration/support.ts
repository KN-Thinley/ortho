import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

const url = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;

export function serviceClient(): SupabaseClient<Database> {
  return createClient<Database>(url(), process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function anonClient(): SupabaseClient<Database> {
  return createClient<Database>(url(), process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export const uniqueEmail = (prefix = "it") => `${prefix}-${randomUUID().slice(0, 8)}@local.test`;

/** An active user with a known password, already past the forced change. Returns a signed-in client. */
export async function signedInUser(role: "admin" | "contributor") {
  const admin = serviceClient();
  const email = uniqueEmail(role);
  const password = `pw-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: `IT ${role}` },
  });
  if (error) throw error;
  await admin.from("profiles").update({ role, must_change_password: false }).eq("id", data.user.id);
  const client = anonClient();
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw signInError;
  return { id: data.user.id, email, password, client };
}

export async function canSignIn(email: string, password: string) {
  const { error } = await anonClient().auth.signInWithPassword({ email, password });
  return error ? (error.code ?? "error") : "ok";
}

export async function tshanglaId(): Promise<number> {
  const { data, error } = await serviceClient().from("dialects").select("id").eq("code", "tsj").single();
  if (error) throw error;
  return data.id;
}
