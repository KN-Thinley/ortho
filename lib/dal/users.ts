import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import type { CreateUserInput, UpdateUserInput } from "@/lib/admin/schemas";
import { generateTempPassword } from "@/lib/admin/temp-password";
import type { Role } from "@/lib/auth/session-core";
import type { Database } from "@/lib/supabase/database.types";
import { t } from "@/messages";

type Client = SupabaseClient<Database>;

/**
 * `actor` is the signed-in admin's client: profile and dialect changes run
 * through it so RLS applies and the audit log records who did it.
 * `admin` is the service-role client, used only for auth.admin.* calls.
 * Callers must have checked requireAdmin() first.
 */
export type UserClients = { actor: Client; admin: Client };

export type UserRow = {
  id: string;
  displayName: string;
  email: string;
  role: Role;
  isActive: boolean;
  mustChangePassword: boolean;
  dialectIds: number[];
  lastSignInAt: string | null;
  createdAt: string;
};

const BAN_FOREVER = "876000h"; // 100 years: Supabase's way to block sign-in

type PgError = { code?: string } | null;

function rpcFailure<T>(error: PgError, selfMessage: string): ActionResult<T> {
  switch (error?.code) {
    case "OR002":
      return fail("forbidden", selfMessage);
    case "42501":
      return fail("forbidden", t("common.error"));
    case "P0002":
      return fail("not_found", t("admin.users.errors.notFound"));
    case "23503":
      return fail("validation", t("admin.users.errors.dialectUnknown"));
    case "23514":
      return fail("validation", t("common.checkForm"), { displayName: [t("admin.users.errors.nameRequired")] });
    default:
      return fail("server", t("common.error"));
  }
}

export async function listUsers({ actor, admin }: UserClients): Promise<UserRow[]> {
  const [{ data: profiles, error }, emails] = await Promise.all([
    actor
      .from("profiles")
      .select("id, display_name, role, is_active, must_change_password, created_at, contributor_dialects(dialect_id)"),
    listAuthUsers(admin),
  ]);
  if (error) throw error;

  return profiles
    .map((p) => {
      const auth = emails.get(p.id);
      return {
        id: p.id,
        displayName: p.display_name,
        email: auth?.email ?? "",
        role: p.role,
        isActive: p.is_active,
        mustChangePassword: p.must_change_password,
        dialectIds: p.contributor_dialects.map((d) => d.dialect_id),
        lastSignInAt: auth?.lastSignInAt ?? null,
        createdAt: p.created_at,
      };
    })
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

async function listAuthUsers(admin: Client) {
  const byId = new Map<string, { email: string; lastSignInAt: string | null }>();
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    for (const u of data.users) byId.set(u.id, { email: u.email ?? "", lastSignInAt: u.last_sign_in_at ?? null });
    if (data.users.length < 1000) return byId;
  }
}

export async function createUserAccount(
  { actor, admin }: UserClients,
  input: CreateUserInput,
): Promise<ActionResult<{ userId: string; tempPassword: string }>> {
  const tempPassword = generateTempPassword();
  const { data, error } = await admin.auth.admin.createUser({
    email: input.email,
    password: tempPassword,
    email_confirm: true,
    user_metadata: { display_name: input.displayName },
  });
  if (error) {
    return error.code === "email_exists"
      ? fail("conflict", t("common.checkForm"), { email: [t("admin.users.errors.emailTaken")] })
      : fail("server", t("common.error"));
  }

  const userId = data.user.id;
  const { error: rpcError } = await actor.rpc("admin_update_user", {
    p_user: userId,
    p_display_name: input.displayName,
    p_role: input.role,
    p_dialect_ids: input.dialectIds,
  });
  if (rpcError) {
    // Don't leave a half-configured account behind.
    const { error: cleanupError } = await admin.auth.admin.deleteUser(userId);
    if (cleanupError) {
      console.error("createUserAccount: rollback failed; orphaned auth user", userId, cleanupError.code);
      return fail("server", t("admin.users.errors.partialCreate"));
    }
    return rpcFailure(rpcError, t("admin.users.errors.selfRole"));
  }
  return ok({ userId, tempPassword });
}

export async function updateUserAccount({ actor }: UserClients, input: UpdateUserInput): Promise<ActionResult> {
  const { error } = await actor.rpc("admin_update_user", {
    p_user: input.userId,
    p_display_name: input.displayName,
    p_role: input.role,
    p_dialect_ids: input.dialectIds,
  });
  return error ? rpcFailure(error, t("admin.users.errors.selfRole")) : ok(undefined);
}

export async function setUserActive(
  { actor, admin }: UserClients,
  userId: string,
  active: boolean,
): Promise<ActionResult> {
  // Profile first: the RPC enforces admin-only and no self-deactivation.
  const { error } = await actor.rpc("admin_set_user_active", { p_user: userId, p_active: active });
  if (error) return rpcFailure(error, t("admin.users.errors.selfDeactivate"));

  // Then the Auth ban, which blocks sign-in and session refresh.
  const { error: banError } = await admin.auth.admin.updateUserById(userId, {
    ban_duration: active ? "none" : BAN_FOREVER,
  });
  if (banError) {
    const { error: revertError } = await actor.rpc("admin_set_user_active", { p_user: userId, p_active: !active });
    if (revertError) console.error("setUserActive: revert failed; profile and Auth ban disagree", userId, revertError.code);
    return fail("server", t("common.error"));
  }
  return ok(undefined);
}

export async function resetUserPassword(
  { actor, admin }: UserClients,
  userId: string,
): Promise<ActionResult<{ tempPassword: string }>> {
  const { data: before, error: readError } = await actor
    .from("profiles")
    .select("must_change_password")
    .eq("id", userId)
    .maybeSingle();
  if (readError) return fail("server", t("common.error"));
  if (!before) return fail("not_found", t("admin.users.errors.notFound"));

  // Flag first, so the user can never be left with an unknown password and no prompt to change it.
  const { error: flagError } = await actor.from("profiles").update({ must_change_password: true }).eq("id", userId);
  if (flagError) return fail("server", t("common.error"));

  const tempPassword = generateTempPassword();
  const { error } = await admin.auth.admin.updateUserById(userId, { password: tempPassword });
  if (error) {
    const { error: revertError } = await actor
      .from("profiles")
      .update({ must_change_password: before.must_change_password })
      .eq("id", userId);
    if (revertError) console.error("resetUserPassword: flag revert failed", userId, revertError.code);
    return fail("server", t("common.error"));
  }
  // GoTrue revokes the user's refresh tokens on a password change.
  return ok({ tempPassword });
}
