"use server";

import { revalidatePath } from "next/cache";
import { fail, failValidation, type ActionResult } from "@/lib/action-result";
import { createUserSchema, updateUserSchema, userFormValues, userIdSchema } from "@/lib/admin/schemas";
import { requireAdmin } from "@/lib/dal/session";
import {
  createUserAccount,
  resetUserPassword,
  setUserActive,
  updateUserAccount,
  type UserClients,
} from "@/lib/dal/users";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { t } from "@/messages";

const PATH = "/admin/users";

async function adminClients(): Promise<UserClients> {
  await requireAdmin();
  return { actor: await createClient(), admin: createAdminClient() };
}

export type CreatedUser = { userId: string; displayName: string; tempPassword: string };

export async function createUserAction(
  _prev: ActionResult<CreatedUser> | null,
  formData: FormData,
): Promise<ActionResult<CreatedUser>> {
  const clients = await adminClients();
  const parsed = createUserSchema.safeParse(userFormValues(formData));
  if (!parsed.success) return failValidation(parsed.error, t("common.checkForm"));

  const result = await createUserAccount(clients, parsed.data);
  if (!result.ok) return result;
  revalidatePath(PATH);
  return { ok: true, data: { ...result.data, displayName: parsed.data.displayName } };
}

export async function updateUserAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  const clients = await adminClients();
  const parsed = updateUserSchema.safeParse(userFormValues(formData));
  if (!parsed.success) return failValidation(parsed.error, t("common.checkForm"));

  const result = await updateUserAccount(clients, parsed.data);
  if (result.ok) revalidatePath(PATH);
  return result;
}

export async function setUserActiveAction(userId: string, active: boolean): Promise<ActionResult> {
  const clients = await adminClients();
  const id = userIdSchema.safeParse(userId);
  if (!id.success || typeof active !== "boolean") return fail("validation", t("common.error"));

  const result = await setUserActive(clients, id.data, active);
  if (result.ok) revalidatePath(PATH);
  return result;
}

export async function resetPasswordAction(userId: string): Promise<ActionResult<{ tempPassword: string }>> {
  const clients = await adminClients();
  const id = userIdSchema.safeParse(userId);
  if (!id.success) return fail("validation", t("common.error"));

  const result = await resetUserPassword(clients, id.data);
  if (result.ok) revalidatePath(PATH);
  return result;
}
