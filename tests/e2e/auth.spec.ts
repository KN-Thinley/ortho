import { expect, test } from "@playwright/test";
import { adminClient, createTestUser, deleteTestUser, gotoLogin, signIn, type TestUser } from "./helpers";

test.describe("authentication", () => {
  let user: TestUser;
  test.beforeEach(async () => {
    user = await createTestUser({ name: "Pema Choden" });
  });
  test.afterEach(async () => {
    await deleteTestUser(user);
  });

  test("signed-out visitors are sent to sign in, keeping their destination", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
    await page.goto("/");
    await expect(page).toHaveURL(/\/login$/);
  });

  test("first sign-in forces a password change, then reaches the dashboard", async ({ page }) => {
    await gotoLogin(page);
    await signIn(page, user.email, "not-the-password");
    await expect(page.getByText("Incorrect email or password.")).toBeVisible();
    await expect(page.getByLabel("Email")).toHaveValue(user.email);

    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/change-password$/);

    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/change-password$/);

    await page.getByLabel("New password", { exact: true }).fill("short");
    await page.getByLabel("Confirm new password").fill("short");
    await page.getByRole("button", { name: "Save password" }).click();
    await expect(page.getByText("Use at least 10 characters.")).toBeVisible();

    await page.getByLabel("New password", { exact: true }).fill("a long mountain phrase");
    await page.getByLabel("Confirm new password").fill("a long mountain phrase");
    await page.getByRole("button", { name: "Save password" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Welcome, Pema Choden");
    await expect(page.getByRole("link", { name: "Dashboard" })).toHaveAttribute("aria-current", "page");

    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);

    await gotoLogin(page, "/login?next=%2Fdashboard");
    await signIn(page, user.email, "a long mountain phrase");
    await expect(page).toHaveURL(/\/dashboard$/);
  });

  test("deactivated users cannot sign in", async ({ page }) => {
    await adminClient().from("profiles").update({ is_active: false }).eq("id", user.id);
    await gotoLogin(page);
    await signIn(page, user.email, user.password);
    await expect(page.getByText("This account has been deactivated.", { exact: false })).toBeVisible();
    await expect(page).toHaveURL(/\/login/);
  });

  test("external ?next= targets are ignored", async ({ page }) => {
    await adminClient().from("profiles").update({ must_change_password: false }).eq("id", user.id);
    await gotoLogin(page, "/login?next=https%3A%2F%2Fevil.example");
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/localhost:3100\/dashboard$/);
  });

  test("a user deactivated while signed in is signed out on the next page load (no redirect loop)", async ({ page }) => {
    await adminClient().from("profiles").update({ must_change_password: false }).eq("id", user.id);
    await gotoLogin(page);
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);

    // The JWT still says is_active=true; only the database knows.
    await adminClient().from("profiles").update({ is_active: false }).eq("id", user.id);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?reason=inactive$/);
    await expect(page.getByText("This account has been deactivated.", { exact: false })).toBeVisible();

    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard$/);
  });

  test("a password reset while signed in sends the user to change it (no redirect loop)", async ({ page }) => {
    await adminClient().from("profiles").update({ must_change_password: false }).eq("id", user.id);
    await gotoLogin(page);
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard$/);

    await adminClient().from("profiles").update({ must_change_password: true }).eq("id", user.id);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/change-password$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Choose your password");
  });

  test("the query string survives the trip through sign-in", async ({ page }) => {
    await adminClient().from("profiles").update({ must_change_password: false }).eq("id", user.id);
    await page.goto("/dashboard?tab=week");
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard%3Ftab%3Dweek$/);
    await page.waitForFunction(() =>
      Object.keys(document.querySelector("input[name=email]") ?? {}).some((k) => k.startsWith("__react")),
    );
    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/dashboard\?tab=week$/);
  });
});
