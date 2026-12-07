import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createUserAccount,
  listUsers,
  resetUserPassword,
  setUserActive,
  updateUserAccount,
  type UserClients,
} from "@/lib/dal/users";
import { canSignIn, serviceClient, signedInUser, tshanglaId, uniqueEmail } from "./support";

let clients: UserClients;
let adminUser: Awaited<ReturnType<typeof signedInUser>>;
let tsj: number;
const created: string[] = [];

beforeAll(async () => {
  adminUser = await signedInUser("admin");
  clients = { actor: adminUser.client, admin: serviceClient() };
  tsj = await tshanglaId();
  created.push(adminUser.id);
});

afterAll(async () => {
  for (const id of created) await serviceClient().auth.admin.deleteUser(id);
});

describe("createUserAccount", () => {
  it("creates a contributor with dialects and a working temporary password", async () => {
    const email = uniqueEmail("new");
    const result = await createUserAccount(clients, { displayName: "Ugyen", email, role: "contributor", dialectIds: [tsj] });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    created.push(result.data.userId);

    const { data: profile } = await serviceClient()
      .from("profiles")
      .select("display_name, role, must_change_password, contributor_dialects(dialect_id)")
      .eq("id", result.data.userId)
      .single();
    expect(profile).toEqual({
      display_name: "Ugyen",
      role: "contributor",
      must_change_password: true,
      contributor_dialects: [{ dialect_id: tsj }],
    });
    expect(await canSignIn(email, result.data.tempPassword)).toBe("ok");

    const { data: audit } = await serviceClient()
      .from("audit_log")
      .select("actor")
      .eq("table_name", "profiles")
      .eq("row_id", result.data.userId)
      .eq("action", "UPDATE");
    expect(audit?.some((a) => a.actor === adminUser.id)).toBe(true);
  });

  it("reports an email that already exists as a field error", async () => {
    const result = await createUserAccount(clients, {
      displayName: "Dup",
      email: adminUser.email,
      role: "contributor",
      dialectIds: [],
    });
    expect(result).toMatchObject({ ok: false, error: { code: "conflict", fieldErrors: { email: expect.any(Array) } } });
  });

  it("rolls back the auth user when configuring the profile fails", async () => {
    const email = uniqueEmail("rollback");
    const result = await createUserAccount(clients, {
      displayName: "Rollback",
      email,
      role: "contributor",
      dialectIds: [32000], // no such dialect → FK violation
    });
    expect(result).toMatchObject({ ok: false, error: { code: "validation" } });
    const { data } = await serviceClient().auth.admin.listUsers({ perPage: 1000 });
    expect(data.users.some((u) => u.email === email)).toBe(false);
  });

  it("rolls back when the actor is not an admin", async () => {
    const contributor = await signedInUser("contributor");
    created.push(contributor.id);
    const email = uniqueEmail("notadmin");
    const result = await createUserAccount(
      { actor: contributor.client, admin: serviceClient() },
      { displayName: "X", email, role: "admin", dialectIds: [] },
    );
    expect(result).toMatchObject({ ok: false, error: { code: "forbidden" } });
    const { data } = await serviceClient().auth.admin.listUsers({ perPage: 1000 });
    expect(data.users.some((u) => u.email === email)).toBe(false);
  });
});

describe("setUserActive", () => {
  it("deactivation blocks sign-in; reactivation restores it", async () => {
    const target = await signedInUser("contributor");
    created.push(target.id);

    expect(await setUserActive(clients, target.id, false)).toEqual({ ok: true, data: undefined });
    expect(await canSignIn(target.email, target.password)).toBe("user_banned");
    const { data: off } = await serviceClient().from("profiles").select("is_active").eq("id", target.id).single();
    expect(off?.is_active).toBe(false);

    expect((await setUserActive(clients, target.id, true)).ok).toBe(true);
    expect(await canSignIn(target.email, target.password)).toBe("ok");
  });

  it("deactivation ends the user's existing sessions", async () => {
    const target = await signedInUser("contributor");
    created.push(target.id);
    expect((await setUserActive(clients, target.id, false)).ok).toBe(true);
    const { error } = await target.client.auth.refreshSession();
    expect(error).not.toBeNull();
  });

  it("refuses to deactivate yourself and leaves your account untouched", async () => {
    const result = await setUserActive(clients, adminUser.id, false);
    expect(result).toMatchObject({ ok: false, error: { code: "forbidden" } });
    expect(await canSignIn(adminUser.email, adminUser.password)).toBe("ok");
  });
});

describe("resetUserPassword", () => {
  it("issues a new temporary password, invalidates the old one and forces a change", async () => {
    const target = await signedInUser("contributor");
    created.push(target.id);

    const result = await resetUserPassword(clients, target.id);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(await canSignIn(target.email, target.password)).toBe("invalid_credentials");
    expect(await canSignIn(target.email, result.data.tempPassword)).toBe("ok");
    const { data } = await serviceClient().from("profiles").select("must_change_password").eq("id", target.id).single();
    expect(data?.must_change_password).toBe(true);
  });

  it("ends the user's existing sessions", async () => {
    const target = await signedInUser("contributor");
    created.push(target.id);
    expect((await resetUserPassword(clients, target.id)).ok).toBe(true);
    const { error } = await target.client.auth.refreshSession();
    expect(error?.code).toBe("refresh_token_not_found");
  });

  it("reports unknown users", async () => {
    expect(await resetUserPassword(clients, crypto.randomUUID())).toMatchObject({
      ok: false,
      error: { code: "not_found" },
    });
  });
});

describe("updateUserAccount and listUsers", () => {
  it("updates name, role and dialects, and lists them with emails", async () => {
    const target = await signedInUser("contributor");
    created.push(target.id);

    expect(
      (await updateUserAccount(clients, { userId: target.id, displayName: "Renamed", role: "admin", dialectIds: [tsj] }))
        .ok,
    ).toBe(true);
    const row = (await listUsers(clients)).find((u) => u.id === target.id);
    expect(row).toMatchObject({ displayName: "Renamed", email: target.email, role: "admin", dialectIds: [tsj] });
  });

  it("refuses to remove your own admin role", async () => {
    const result = await updateUserAccount(clients, {
      userId: adminUser.id,
      displayName: "Me",
      role: "contributor",
      dialectIds: [],
    });
    expect(result).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });
});
