import { expect, test, type Page } from "@playwright/test";
import { strToU8, zipSync } from "fflate";
import { adminClient, createTestUser, gotoLogin, signIn, type TestUser } from "./helpers";

// Random Tibetan syllables: projects run in parallel against one database.
const letter = () => String.fromCodePoint(0x0f40 + Math.floor(Math.random() * 0x28));
const word = () => `${letter()}${letter()}\u0F0B${letter()}`;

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

/** A cell by column and row name ("new row", or "No. 12"); the top one if several match. */
const cell = (page: Page, column: string, row: string) => page.getByLabel(`${column}, ${row}`, { exact: true }).first();

async function gotoTable(page: Page) {
  await gotoHydrated(page, "/entries/new", "table input");
}

/** The saved entry with this Tshangla spelling, once autosave has stored it. */
async function savedEntry(form: string) {
  let found: { id: number; entry_no: number; status: string } | null = null;
  await expect
    .poll(async () => {
      const { data } = await adminClient().from("dialect_forms").select("id, entry_no, status").eq("created_by", user.id).eq("form", form);
      found = data?.[0] ?? null;
      return found;
    })
    .not.toBeNull();
  return found!;
}

/** Types one word into the new row at the top and waits until it has saved itself. */
async function addWord(page: Page, dz: string, en: string, form: string) {
  await gotoTable(page);
  await cell(page, "Dzongkha", "new row").fill(dz);
  await cell(page, "Tshangla", "new row").fill(form);
  await cell(page, "English", "new row").fill(en);
  const entry = await savedEntry(form);
  await expect(cell(page, "English", `No. ${entry.entry_no}`)).toHaveValue(en);
  return entry;
}

/** A minimal .docx whose body is one table. */
function docxWithTable(rows: string[][]): Buffer {
  const esc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const xml =
    '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl>' +
    rows.map((r) => `<w:tr>${r.map((c) => `<w:tc><w:p><w:r><w:t>${esc(c)}</w:t></w:r></w:p></w:tc>`).join("")}</w:tr>`).join("") +
    "</w:tbl></w:body></w:document>";
  return Buffer.from(zipSync({ "word/document.xml": strToU8(xml) }));
}

test("a typed word saves itself, gets a number, stays editable, and is listed under the new row next time", async ({ page }) => {
  const form = word();
  const { entry_no: no } = await addWord(page, word(), "e2e first", form);

  // Edit it in place: saved again, still the same number.
  await cell(page, "English", `No. ${no}`).fill("e2e first, edited");
  await cell(page, "Note", `No. ${no}`).fill("Noun");
  await expect
    .poll(async () => (await adminClient().from("dialect_forms").select("note, lexemes(en)").eq("entry_no", no).eq("created_by", user.id).single()).data)
    .toEqual({ note: "Noun", lexemes: { en: "e2e first, edited" } });

  // Enter starts the next word in a new row at the top.
  await cell(page, "Note", `No. ${no}`).press("Enter");
  await expect(cell(page, "Dzongkha", "new row")).toBeFocused();
  await cell(page, "Tshangla", "new row").fill(`${form}\u0F0D`);
  const warning = page.getByText("Already exists").locator("..");
  await expect(warning).toContainText(`No. ${no}`);
  await expect(warning).toContainText("yours");

  // Next visit: a blank new row on top, my words below it.
  await gotoTable(page);
  const rows = page.locator("tbody > tr");
  await expect(rows.nth(0).getByLabel("Dzongkha, new row")).toHaveValue("");
  await expect(rows.nth(1).getByLabel(`English, No. ${no}`)).toHaveValue("e2e first, edited");
});

test("words I saved are in the table when I come back, by the tab or a refresh", async ({ page }) => {
  await gotoTable(page);
  // Visit once so the router has a copy of the page from before the save.
  await page.getByRole("link", { name: "Dashboard" }).first().click();
  await expect(page).toHaveURL(/dashboard/);
  await page.getByRole("link", { name: "Add word" }).first().click();
  await expect(page).toHaveURL(/entries\/new/);
  const { entry_no: no } = await (async () => {
    await cell(page, "Dzongkha", "new row").fill(word());
    const form = word();
    await cell(page, "Tshangla", "new row").fill(form);
    await cell(page, "English", "new row").fill("e2e come back");
    return savedEntry(form);
  })();
  await expect(cell(page, "English", `No. ${no}`)).toHaveValue("e2e come back");

  await page.getByRole("link", { name: "Dashboard" }).first().click();
  await expect(page).toHaveURL(/dashboard/);
  await page.getByRole("link", { name: "Add word" }).first().click();
  await expect(page).toHaveURL(/entries\/new/);
  await expect(cell(page, "English", `No. ${no}`)).toHaveValue("e2e come back");

  await page.reload();
  await expect(cell(page, "English", `No. ${no}`)).toHaveValue("e2e come back");
});

test("rows that aren't valid aren't saved, and say why once you leave them", async ({ page }) => {
  await gotoTable(page);
  await cell(page, "Dzongkha", "new row").fill("water");
  await cell(page, "English", "new row").fill("e2e bad");
  await page.getByRole("heading", { name: "Add a word" }).click();
  await expect(page.getByText("Use Dzongkha script only.")).toBeVisible();
  await expect(page.getByText("Required.")).toBeVisible();
  await expect(page.getByRole("img", { name: "Not saved yet" }).first()).toBeVisible();
  const { count } = await adminClient().from("dialect_forms").select("id", { count: "exact", head: true }).eq("created_by", user.id);
  expect(count).toBe(0);
});

test("approved words are locked; sent-back words show the reason and are resubmitted by an edit; words can be deleted", async ({ page }) => {
  const approved = await addWord(page, word(), "e2e approved", word());
  const rejected = await addWord(page, word(), "e2e rejected", word());
  const doomed = await addWord(page, word(), "e2e doomed", word());
  const db = adminClient();
  await db.from("dialect_forms").update({ status: "approved" }).eq("id", approved.id);
  await db.from("dialect_forms").update({ status: "rejected", review_note: "Check the vowel" }).eq("id", rejected.id);

  await gotoTable(page);
  await expect(page.getByLabel(`English, No. ${approved.entry_no}`, { exact: true })).toHaveCount(0);
  await expect(page.getByRole("img", { name: "Approved. It can’t be changed." })).toBeVisible();
  await expect(page.getByText("Check the vowel")).toBeVisible();

  await cell(page, "Note", `No. ${rejected.entry_no}`).fill("fixed");
  await expect.poll(async () => (await db.from("dialect_forms").select("status").eq("id", rejected.id).single()).data!.status).toBe("pending");

  await page.getByRole("button", { name: `Delete No. ${doomed.entry_no}` }).click();
  await page.getByRole("dialog", { name: "Delete this entry?" }).getByRole("button", { name: "Delete" }).click();
  await expect(cell(page, "English", `No. ${doomed.entry_no}`)).toHaveCount(0);
  expect((await db.from("dialect_forms").select("id").eq("id", doomed.id)).data).toEqual([]);
});

test("importing a .docx adds the rows on top and saves them", async ({ page }) => {
  const [a, b] = [word(), word()];
  await gotoTable(page);
  await page.locator("input[type=file]").setInputFiles({
    name: "words.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: docxWithTable([
      ["Dzongkha", "Tshangla", "English", "Note"],
      [a, b, "e2e imported", "Noun"],
      [b, a, "", ""],
      [a, "", "no tshangla", ""],
    ]),
  });
  await expect(page.getByText("Added and saved 2 rows from words.docx.", { exact: false })).toBeVisible();
  await expect(page.getByText("Required.")).toBeVisible();
  const { data } = await adminClient().from("dialect_forms").select("note").eq("created_by", user.id);
  expect(data).toHaveLength(2);

  await page.locator("input[type=file]").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
  await expect(page.getByText("Choose a Word file (.docx)", { exact: false })).toBeVisible();
});

test("my entries: see the reviewer's note, resubmit, delete; approved ones are locked", async ({ page }) => {
  for (const en of ["e2e one", "e2e two", "e2e three"]) await addWord(page, word(), en, word());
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
