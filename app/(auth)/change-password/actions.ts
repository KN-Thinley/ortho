"use server";

import { redirect } from "next/navigation";
import { fail, failValidation, type ActionResult } from "@/lib/action-result";
import { changePasswordSchema } from "@/lib/auth/schemas";
import { getCurrentUser } from "@/lib/dal/session";
import { createClient } from "@/lib/supabase/server";
import { t } from "@/messages";

export async function changePassword(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  const parsed = changePasswordSchema.safeParse({
    password: formData.get("password"),
    confirm: formData.get("confirm"),
  });
  if (!parsed.success) return failValidation(parsed.error, t("common.checkForm"));

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === "same_password") {
      return fail("validation", t("common.checkForm"), { password: [t("auth.errors.samePassword")] });
    }
    if (error.code === "weak_password") {
      return fail("validation", t("common.checkForm"), { password: [t("auth.errors.weakPassword")] });
    }
    return fail("server", t("common.error"));
  }

  // The password is now changed. If clearing the flag or refreshing the JWT
  // fails, retrying here would hit "same password", so sign out instead and
  // let the user sign in with the new password.
  const { error: rpcError } = await supabase.rpc("complete_password_change");
  if (rpcError) redirect("/auth/signout?reason=password-changed");

  // Fetch a fresh JWT so proxy.ts sees the cleared must_change_password claim.
  const { error: refreshError } = await supabase.auth.refreshSession();
  if (refreshError) redirect("/auth/signout?reason=password-changed");
  redirect("/dashboard");
}
