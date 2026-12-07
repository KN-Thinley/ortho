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

const cell = (page: Page, column: string, n: number) => page.getByLabel(`${column}, row ${n}`, { exact: true });

async function gotoTable(page: Page) {
  await gotoHydrated(page, "/entries/new", "table input");
}

/** Saves one word through the table. */
async function addWord(page: Page, dz: string, en: string, form: string) {
  await gotoTable(page);
  await cell(page, "Dzongkha", 1).fill(dz);
  await cell(page, "Tshangla", 1).fill(form);
  await cell(page, "English", 1).fill(en);
  await page.getByRole("button", { name: "Save 1 row" }).click();
  await expect(page.getByText(/^Saved as No\. \d+/)).toBeVisible();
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

test("type rows into the table: Enter moves down, repeats are flagged, saved rows get numbers", async ({ page }) => {
  const form = word();
  await gotoTable(page);
  await cell(page, "Dzongkha", 1).fill(word());
  await cell(page, "Tshangla", 1).fill(form);
  await cell(page, "Tshangla", 1).press("Enter");
  await expect(cell(page, "Tshangla", 2)).toBeFocused();
  await cell(page, "Tshangla", 2).fill(`${form}\u0F0D`);
  await cell(page, "Dzongkha", 2).fill(word());
  await cell(page, "English", 2).fill("e2e second");
  await cell(page, "Note", 2).fill("Noun");
  await expect(page.getByText("Also in row 1")).toBeVisible();
  await expect(page.getByText("Also in row 2")).toBeVisible();

  await page.getByRole("button", { name: "Save 2 rows" }).click();
  await expect(page.getByText(/^Saved 2, numbered \d+ to \d+/)).toBeVisible();
  const { data } = await adminClient().from("dialect_forms").select("entry_no, note").eq("created_by", user.id).order("entry_no");
  expect(data!.map((r) => r.note)).toEqual([null, "Noun"]);
  expect(data![1].entry_no).toBe(data![0].entry_no + 1);

  // The spelling is now in the dictionary: typing it again warns, with the number.
  await cell(page, "Tshangla", 1).fill(form);
  const warning = page.getByText("Already exists").locator("..");
  await expect(warning).toContainText(`No. ${data![0].entry_no}`);
  await expect(warning).toContainText("yours");
});

test("rows with errors stay in the table with their values; valid rows are saved", async ({ page }) => {
  await gotoTable(page);
  await cell(page, "Dzongkha", 1).fill("water");
  await cell(page, "English", 1).fill("e2e bad");
  await cell(page, "Dzongkha", 2).fill(word());
  await cell(page, "Tshangla", 2).fill(word());
  await page.getByRole("button", { name: "Save 2 rows" }).click();
  await expect(page.getByText(/^Saved as No\. \d+/)).toBeVisible();
  await expect(page.getByText("1 row wasn’t saved.", { exact: false })).toBeVisible();
  await expect(cell(page, "English", 1)).toHaveValue("e2e bad");
  await expect(page.getByText("Use Dzongkha script only.")).toBeVisible();
  await expect(page.getByText("Required.")).toBeVisible();
});

test("import a .docx table into the rows, then save", async ({ page }) => {
  const [a, b] = [word(), word()];
  await gotoTable(page);
  await cell(page, "Dzongkha", 1).fill(word()); // typed rows are kept
  await page.locator("input[type=file]").setInputFiles({
    name: "words.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: docxWithTable([
      ["Dzongkha", "Tshangla", "English", "Note"],
      [a, b, "e2e imported", "Noun"],
      [b, a, "", ""],
      ["", "", "", ""],
    ]),
  });
  await expect(page.getByText("Added 2 rows from words.docx", { exact: false })).toBeVisible();
  await expect(cell(page, "Tshangla", 2)).toHaveValue(b);
  await expect(cell(page, "Note", 2)).toHaveValue("Noun");
  await page.getByRole("button", { name: "Remove row 1", exact: true }).click();
  await page.getByRole("button", { name: "Save 2 rows" }).click();
  await expect(page.getByText(/^Saved 2, numbered/)).toBeVisible();

  await page.locator("input[type=file]").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("x") });
  await expect(page.getByText("Choose a Word file (.docx)", { exact: false })).toBeVisible();
});

test("my entries: see the reviewer's note, resubmit, delete; approved ones are locked", async ({ page }) => {
  for (const en of ["e2e one", "e2e two", "e2e three"]) {
    await addWord(page, word(), en, word());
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
