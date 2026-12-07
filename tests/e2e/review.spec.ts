import { expect, test, type Page } from "@playwright/test";
import { adminClient, createTestUser, gotoLogin, signIn, type TestUser } from "./helpers";

const letter = () => String.fromCodePoint(0x0f40 + Math.floor(Math.random() * 0x28));
const word = () => `${letter()}${letter()}་${letter()}`;

let admin: TestUser;
let contributor: TestUser;
let tag: string;

async function ready(page: Page, user: TestUser) {
  await gotoLogin(page);
  await signIn(page, user.email, user.password);
  await expect(page).toHaveURL(/\/dashboard$/);
}

/**
 * A lexeme with one pending form by the contributor; returns ids. The *_norm
 * columns and entry_no are filled by triggers; the generated insert types
 * still ask for them.
 */
async function seed(en: string) {
  const db = adminClient();
  const { data: tsj } = await db.from("dialects").select("id").eq("code", "tsj").single();
  const { data: lex, error } = await db
    .from("lexemes")
    .insert({ dz: word(), dz_norm: "", en: `${en}-${tag}`, en_norm: "", created_by: contributor.id })
    .select("id")
    .single();
  if (error) throw error;
  const { data: form } = await db
    .from("dialect_forms")
    .insert({ lexeme_id: lex.id, dialect_id: tsj!.id, form: word(), form_norm: "", entry_no: 0, created_by: contributor.id })
    .select("id")
    .single();
  return { lexemeId: lex.id, formId: form!.id };
}

test.beforeEach(async () => {
  tag = Math.random().toString(36).slice(2, 7);
  const db = adminClient();
  admin = await createTestUser({ role: "admin", name: `Admin ${tag}` });
  contributor = await createTestUser({ name: `Contrib ${tag}` });
  await db.from("profiles").update({ must_change_password: false }).in("id", [admin.id, contributor.id]);
});

test.afterEach(async () => {
  const db = adminClient();
  await db.from("dialect_forms").delete().eq("created_by", contributor.id);
  await db.from("lexemes").delete().eq("created_by", contributor.id);
  for (const u of [admin, contributor]) await db.auth.admin.deleteUser(u.id);
});

test("admin approves one form and sends one back; the contributor sees the reason", async ({ page, browser }) => {
  const a = await seed("approve-me");
  const b = await seed("send-back");
  await ready(page, admin);
  await page.getByRole("link", { name: "Review" }).click();

  await page.getByRole("button", { name: `Approve: approve-me-${tag}` }).click();
  await expect(page.getByRole("button", { name: `Approve: approve-me-${tag}` })).toHaveCount(0);

  await page.getByRole("button", { name: `Send back: send-back-${tag}` }).click();
  const sheet = page.getByRole("dialog", { name: "Send back for changes" });
  await sheet.getByRole("button", { name: "Send back" }).click();
  await expect(sheet.getByText("Give a reason so they know what to fix.")).toBeVisible();
  await sheet.getByLabel("Reason").fill("Check the final vowel.");
  await sheet.getByRole("button", { name: "Send back" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: `Send back: send-back-${tag}` })).toHaveCount(0);

  const { data } = await adminClient().from("dialect_forms").select("id, status, review_note").in("id", [a.formId, b.formId]).order("id");
  expect(data!.map((r) => [r.status, r.review_note])).toEqual([
    ["approved", null],
    ["rejected", "Check the final vowel."],
  ]);

  const ctx = await browser.newContext();
  const theirs = await ctx.newPage();
  await ready(theirs, contributor);
  await theirs.goto("/entries");
  await expect(theirs.getByText("Check the final vowel.")).toBeVisible();
  await expect(theirs.getByRole("button", { name: `Edit: approve-me-${tag}` })).toHaveCount(0);
  await ctx.close();
});

test("admin edits a word and merges a duplicate into it", async ({ page }) => {
  const keep = await seed("keep");
  const dup = await seed("dup");
  await ready(page, admin);
  await page.getByRole("link", { name: "Words" }).click();
  await page.getByLabel("Search words").fill(tag);
  await expect(page).toHaveURL(new RegExp(`q=${tag}`));

  await page.getByRole("button", { name: `Actions for keep-${tag}` }).click();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const edit = page.getByRole("dialog", { name: "Edit word" });
  await edit.getByLabel("English meaning").fill(`kept-${tag}`);
  await edit.getByLabel("Part of speech").selectOption("verb");
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("button", { name: `Actions for kept-${tag}` })).toBeVisible();

  await page.getByRole("button", { name: `Actions for dup-${tag}` }).click();
  await page.getByRole("button", { name: "Merge", exact: true }).click();
  const merge = page.getByRole("dialog", { name: "Merge into another word" });
  await merge.getByLabel("Find the word to keep").fill(`kept-${tag}`);
  await merge.locator("label").filter({ hasText: `kept-${tag}` }).click();
  await merge.getByRole("button", { name: "Merge", exact: true }).click();
  await expect(page.getByText("Merged. 1 moved, 0 dropped as duplicates.")).toBeVisible();
  await expect(page.getByRole("button", { name: `Actions for dup-${tag}` })).toHaveCount(0);

  const db = adminClient();
  const { data: lex } = await db.from("lexemes").select("en, part_of_speech").eq("id", keep.lexemeId).single();
  expect(lex).toEqual({ en: `kept-${tag}`, part_of_speech: "verb" });
  const { data: moved } = await db.from("dialect_forms").select("lexeme_id").eq("id", dup.formId).single();
  expect(moved!.lexeme_id).toBe(keep.lexemeId);
});
