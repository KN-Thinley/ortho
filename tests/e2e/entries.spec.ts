import { expect, test, type Page } from "@playwright/test";
import { adminClient, createTestUser, gotoLogin, signIn, type TestUser } from "./helpers";

// Random Tibetan syllables: projects run in parallel against one database.
const letter = () => String.fromCodePoint(0x0f40 + Math.floor(Math.random() * 0x28));
const word = () => `${letter()}${letter()}་${letter()}`;

let user: TestUser;

test.beforeEach(async ({ page }) => {
  const db = adminClient();
  user = await createTestUser();
  const { data: tsj } = await db.from("dialects").select("id").eq("code", "tsj").single();
  await db.from("contributor_dialects").insert({ user_id: user.id, dialect_id: tsj!.id });
  await db.from("profiles").update({ must_change_password: false }).eq("id", user.id);
  await gotoLogin(page);
  await signIn(page, user.email, user.password);
  await expect(page).toHaveURL(/\/dashboard$/);
});

test.afterEach(async () => {
  const db = adminClient();
  await db.from("dialect_forms").delete().eq("created_by", user.id);
  await db.from("lexemes").delete().eq("created_by", user.id);
  await db.auth.admin.deleteUser(user.id);
});

/** Typing before React hydrates would race the controlled fields. */
async function gotoHydrated(page: Page, path: string, selector: string) {
  await page.goto(path);
  await page.waitForFunction(
    (sel) => Object.keys(document.querySelector(sel) ?? {}).some((k) => k.startsWith("__react")),
    selector,
  );
}

async function addWord(page: Page, dz: string, en: string, form: string, pos = "noun") {
  await gotoHydrated(page, "/entries/new", "select[name=partOfSpeech]");
  if (dz) await page.getByLabel("Dzongkha word").fill(dz);
  await page.getByLabel("English meaning").fill(en);
  await page.getByLabel("Part of speech").selectOption(pos);
  if (form) await page.getByLabel("Tshangla word").fill(form);
}

test("add a word, get a duplicate warning, and save anyway", async ({ page }) => {
  const dz = word();
  const form = word();
  await addWord(page, dz, "e2e water", form);
  await page.getByRole("button", { name: "Save word" }).click();
  await expect(page.getByText("Saved.", { exact: false })).toBeVisible();

  await page.getByRole("button", { name: "Add another" }).click();
  await page.getByLabel("Dzongkha word").fill(dz);
  await page.getByRole("button", { name: /e2e water/ }).click(); // existing lexeme suggestion
  await expect(page.getByText("Adding to")).toBeVisible();
  await page.getByLabel("Tshangla word").fill(form);
  await page.getByLabel("Village or region").fill("Kanglung");
  await page.getByRole("button", { name: "Save word" }).click();

  const warning = page.getByRole("dialog", { name: "This might already be recorded" });
  await expect(warning.getByText("yours")).toBeVisible();
  await warning.getByRole("button", { name: "Save anyway" }).click();
  await expect(page.getByText("Saved.", { exact: false })).toBeVisible();

  const { count } = await adminClient()
    .from("dialect_forms")
    .select("id", { count: "exact", head: true })
    .eq("created_by", user.id);
  expect(count).toBe(2);
});

test("validation errors keep what was typed, including the part of speech", async ({ page }) => {
  // Regression guard: React's post-action form reset blanked this select.
  await addWord(page, "", "e2e bad", "", "verb");
  await page.getByRole("button", { name: "Save word" }).click();
  await expect(page.getByText("Required.").first()).toBeVisible();
  await expect(page.getByLabel("English meaning")).toHaveValue("e2e bad");
  await expect(page.getByLabel("Part of speech")).toHaveValue("verb");

  await page.getByLabel("Dzongkha word").fill("water");
  await page.getByLabel("Tshangla word").fill("pani");
  await page.getByRole("button", { name: "Save word" }).click();
  await expect(page.getByText("Use Dzongkha script only.").first()).toBeVisible();
});

test("my entries: see the reviewer's note, resubmit, delete; approved ones are locked", async ({ page }) => {
  for (const en of ["e2e one", "e2e two", "e2e three"]) {
    await addWord(page, word(), en, word());
    await page.getByRole("button", { name: "Save word" }).click();
    await expect(page.getByText("Saved.", { exact: false })).toBeVisible();
  }
  const db = adminClient();
  const id = async (en: string) =>
    (await db.from("dialect_forms").select("id, lexemes!inner(en)").eq("created_by", user.id).eq("lexemes.en", en).single()).data!.id;
  await db.from("dialect_forms").update({ status: "rejected", review_note: "Check the vowel" }).eq("id", await id("e2e one"));
  await db.from("dialect_forms").update({ status: "approved" }).eq("id", await id("e2e two"));

  await page.goto("/entries");
  await expect(page.getByText("Check the vowel")).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit: e2e two" })).toHaveCount(0);

  await page.getByRole("button", { name: "Edit: e2e one" }).click();
  const edit = page.getByRole("dialog", { name: "Edit entry" });
  await edit.getByLabel("Tshangla word").fill(word());
  await edit.getByRole("button", { name: "Save and resubmit" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Check the vowel")).toHaveCount(0);

  await page.getByRole("button", { name: "Delete: e2e three" }).click();
  await page.getByRole("dialog", { name: "Delete this entry?" }).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("button", { name: "Edit: e2e three" })).toHaveCount(0);

  const { data } = await db.from("dialect_forms").select("status, lexemes!inner(en)").eq("created_by", user.id).order("id");
  expect(data!.map((r) => [r.lexemes.en, r.status])).toEqual([
    ["e2e one", "pending"],
    ["e2e two", "approved"],
  ]);
});

/** One second of 8 kHz, 8-bit mono silence. */
function silentWav(): Buffer {
  const samples = 8000;
  const b = Buffer.alloc(44 + samples, 0x80);
  b.write("RIFF", 0);
  b.writeUInt32LE(36 + samples, 4);
  b.write("WAVEfmt ", 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24);
  b.writeUInt32LE(8000, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write("data", 36);
  b.writeUInt32LE(samples, 40);
  return b;
}

test("resubmitting with only a new recording works, and a failed upload keeps the sheet open", async ({ page }) => {
  await addWord(page, word(), "e2e audio only", word());
  await page.getByRole("button", { name: "Save word" }).click();
  await expect(page.getByText("Saved.", { exact: false })).toBeVisible();
  const db = adminClient();
  const { data: row } = await db.from("dialect_forms").select("id").eq("created_by", user.id).single();
  await db.from("dialect_forms").update({ status: "rejected", review_note: "Please add a recording" }).eq("id", row!.id);

  await gotoHydrated(page, "/entries", "main button");
  await page.getByRole("button", { name: "Edit: e2e audio only" }).click();
  const edit = page.getByRole("dialog", { name: "Edit entry" });
  await edit.locator("input[type=file]").setInputFiles({ name: "clip.wav", mimeType: "audio/wav", buffer: silentWav() });

  await page.route("**/storage/v1/object/audio/**", (route) => route.fulfill({ status: 500, body: "{}" }));
  await edit.getByRole("button", { name: "Save and resubmit" }).click();
  await expect(edit.getByText("the recording couldn’t be updated", { exact: false })).toBeVisible();
  await expect(edit).toBeVisible();

  await page.unroute("**/storage/v1/object/audio/**");
  await edit.getByRole("button", { name: "Save and resubmit" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  const { data } = await db.from("dialect_forms").select("status, audio_path").eq("id", row!.id).single();
  expect(data!.status).toBe("pending");
  expect(data!.audio_path).toBe(`${user.id}/${row!.id}.wav`);
});
