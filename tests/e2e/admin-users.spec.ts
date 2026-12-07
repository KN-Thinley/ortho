import { expect, test, type Page } from "@playwright/test";
import { adminClient, createTestUser, gotoLogin, signIn, type TestUser } from "./helpers";

async function signInReady(page: Page, user: TestUser) {
  await adminClient().from("profiles").update({ must_change_password: false }).eq("id", user.id);
  await gotoLogin(page);
  await signIn(page, user.email, user.password);
  await expect(page).toHaveURL(/\/dashboard$/);
}

test.describe("admin user management", () => {
  const cleanup: string[] = [];
  test.afterEach(async () => {
    for (const id of cleanup.splice(0)) await adminClient().auth.admin.deleteUser(id);
  });

  test("contributors can't see or open the users page", async ({ page }) => {
    const contributor = await createTestUser();
    cleanup.push(contributor.id);
    await signInReady(page, contributor);
    await expect(page.getByRole("link", { name: "Users" })).toHaveCount(0);
    await page.goto("/admin/users");
    await expect(page.getByRole("heading", { name: /could not be found|404/i }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Add user" })).toHaveCount(0);
  });

  test("an admin creates, deactivates, reactivates and resets a contributor", async ({ page, browser }) => {
    const admin = await createTestUser({ role: "admin", name: "Admin Person" });
    cleanup.push(admin.id);
    await signInReady(page, admin);
    await page.getByRole("link", { name: "Users" }).click();
    await expect(page).toHaveURL(/\/admin\/users$/);

    // Create (unique per run: projects run in parallel against one database)
    const suffix = Math.random().toString(36).slice(2, 7);
    const name = `Dechen ${suffix}`;
    const email = `e2e-new-${suffix}@local.test`;
    await page.getByRole("button", { name: "Add user" }).click();
    const create = page.getByRole("dialog", { name: "Add user" });
    await create.getByLabel("Name").fill(name);
    await create.getByLabel("Email").fill(email);
    await create.getByRole("button", { name: "Create account" }).click();
    const reveal = page.getByRole("dialog", { name: `Account created for ${name}` });
    const tempPassword = await reveal.locator("output").innerText();
    expect(tempPassword).toMatch(/^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/);
    await reveal.getByRole("button", { name: "Done" }).click();
    await expect(page.getByText(email)).toBeVisible();
    const { data: created } = await adminClient().auth.admin.listUsers({ perPage: 1000 });
    const newId = created.users.find((u) => u.email === email)!.id;
    cleanup.push(newId);

    // The new user can sign in with the temporary password and is asked to change it.
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await gotoLogin(otherPage);
    await signIn(otherPage, email, tempPassword);
    await expect(otherPage).toHaveURL(/\/change-password$/);
    await other.close();

    // Duplicate email is reported on the field
    await page.getByRole("button", { name: "Add user" }).click();
    const again = page.getByRole("dialog", { name: "Add user" });
    await again.getByLabel("Name").fill("Someone");
    await again.getByLabel("Email").fill(email);
    await again.getByRole("button", { name: "Create account" }).click();
    await expect(again.getByText("An account with this email already exists.")).toBeVisible();
    await page.keyboard.press("Escape");

    // Deactivate
    await page.getByRole("button", { name: `Actions for ${name}` }).click();
    await page.getByRole("button", { name: "Deactivate" }).click();
    await page.getByRole("dialog", { name: `Deactivate ${name}?` }).getByRole("button", { name: "Deactivate" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByText("Inactive", { exact: true }).first().click();
    await expect(page.getByText(email)).toBeVisible();

    const blocked = await browser.newContext();
    const blockedPage = await blocked.newPage();
    await gotoLogin(blockedPage);
    await signIn(blockedPage, email, tempPassword);
    await expect(blockedPage.getByText("This account has been deactivated.", { exact: false })).toBeVisible();
    await blocked.close();

    // Reactivate
    await page.getByRole("button", { name: `Actions for ${name}` }).click();
    await page.getByRole("button", { name: "Reactivate" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Reset password: old one stops working, new one works
    await page.getByText("All", { exact: true }).click();
    await page.getByRole("button", { name: `Actions for ${name}` }).click();
    await page.getByRole("button", { name: "Reset password" }).click();
    await page.getByRole("dialog", { name: new RegExp(`Reset password for ${name}`) }).getByRole("button", { name: "Reset password" }).click();
    const newPassword = await page.getByRole("dialog", { name: /New temporary password/ }).locator("output").innerText();
    expect(newPassword).not.toBe(tempPassword);

    const after = await browser.newContext();
    const afterPage = await after.newPage();
    await gotoLogin(afterPage);
    await signIn(afterPage, email, tempPassword);
    await expect(afterPage.getByText("Incorrect email or password.")).toBeVisible();
    await signIn(afterPage, email, newPassword);
    await expect(afterPage).toHaveURL(/\/change-password$/);
    await after.close();
  });

  test("an admin can't deactivate themselves or drop their own admin role", async ({ page }) => {
    const name = `Solo ${Math.random().toString(36).slice(2, 7)}`;
    const admin = await createTestUser({ role: "admin", name });
    cleanup.push(admin.id);
    await signInReady(page, admin);
    await page.goto("/admin/users");
    await page.getByRole("button", { name: `Actions for ${name}` }).click();
    await expect(page.getByRole("button", { name: "Deactivate" })).toHaveCount(0);
    await page.getByRole("button", { name: "Edit" }).click();
    const edit = page.getByRole("dialog", { name: `Edit ${name}` });
    await expect(edit.getByText("You can’t remove your own admin role.")).toBeVisible();
    await expect(edit.getByRole("radio")).toHaveCount(0);
  });

  test("saving an edit keeps assignments to inactive dialects", async ({ page }) => {
    const db = adminClient();
    const code = `x${Math.random().toString(36).replace(/[^a-z]/g, "").slice(0, 6)}`;
    const { data: dialect, error } = await db
      .from("dialects")
      .insert({ code, name_en: `Retired ${code}`, name_dz: "\u0F40", is_active: false })
      .select("id")
      .single();
    if (error) throw error;
    const name = `Keeper ${code}`;
    const admin = await createTestUser({ role: "admin", name: `Admin ${code}` });
    const target = await createTestUser({ name });
    cleanup.push(admin.id, target.id);
    try {
      await db.from("contributor_dialects").insert({ user_id: target.id, dialect_id: dialect.id });
      await signInReady(page, admin);
      await page.goto("/admin/users");
      await page.getByRole("button", { name: `Actions for ${name}` }).click();
      await page.getByRole("button", { name: "Edit" }).click();
      await page.getByRole("dialog", { name: `Edit ${name}` }).getByRole("button", { name: "Save changes" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      const { data } = await db.from("contributor_dialects").select("dialect_id").eq("user_id", target.id);
      expect(data?.map((r) => r.dialect_id)).toContain(dialect.id);
    } finally {
      await db.from("contributor_dialects").delete().eq("dialect_id", dialect.id);
      await db.from("dialects").delete().eq("id", dialect.id);
    }
  });
});
