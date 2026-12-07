"use server";

import { redirect } from "next/navigation";
import { fail, failValidation, type ActionResult } from "@/lib/action-result";
import { loginSchema, safeNextPath } from "@/lib/auth/schemas";
import { createClient } from "@/lib/supabase/server";
import { t } from "@/messages";

export async function signIn(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const parsed = loginSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
  if (!parsed.success) return failValidation(parsed.error, t("common.checkForm"));

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    return error.code === "user_banned"
      ? fail("forbidden", t("auth.errors.inactive"))
      : fail("validation", t("auth.errors.invalidCredentials"));
  }

  // RLS hides an inactive user's own profile, so null means deactivated.
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("must_change_password")
    .eq("id", data.user.id)
    .maybeSingle();
  if (profileError) {
    await supabase.auth.signOut();
    return fail("server", t("common.error"));
  }
  if (!profile) {
    await supabase.auth.signOut();
    return fail("forbidden", t("auth.errors.inactive"));
  }

  const next = formData.get("next");
  redirect(profile.must_change_password ? "/change-password" : safeNextPath(typeof next === "string" ? next : null));
}
