import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { attachAudio, prepareAudioUpload, removeAudio, signAudioUrls } from "@/lib/dal/audio";
import { deleteEntry, findDzMatches, findEnMatches, findFormMatches, listMyEntries, submitEntries, updateEntry, updateEntryRow } from "@/lib/dal/entries";
import type { EntryRow } from "@/lib/entries/schemas";
import { serviceClient, signedInUser, tshanglaId } from "./support";

// Random Tibetan syllables so parallel/previous runs never collide.
const letter = () => String.fromCodePoint(0x0f40 + Math.floor(Math.random() * 0x29));
const word = (n = 3) => Array.from({ length: n }, letter).join("\u0F0B");

type Contributor = Awaited<ReturnType<typeof signedInUser>>;
let alice: Contributor;
let bob: Contributor;
let dialectId: number;
const users: string[] = [];

async function contributor() {
  const u = await signedInUser("contributor");
  users.push(u.id);
  await serviceClient().from("contributor_dialects").insert({ user_id: u.id, dialect_id: dialectId });
  return u;
}

const row = (over: Partial<EntryRow> = {}): EntryRow => ({ dz: word(), form: word(), ...over });

/** Saves one row and returns its form id. */
async function create(user: Contributor, over: Partial<EntryRow> = {}) {
  const r = await submitEntries(user.client, dialectId, [row(over)]);
  if (!r.ok || !r.data[0].ok) throw new Error("setup");
  return r.data[0].formId;
}

beforeAll(async () => {
  dialectId = await tshanglaId();
  alice = await contributor();
  bob = await contributor();
});

afterAll(async () => {
  const db = serviceClient();
  const { data: forms } = await db.from("dialect_forms").select("lexeme_id").in("created_by", users);
  await db.from("dialect_forms").delete().in("created_by", users);
  await db.from("lexemes").delete().in("id", [...new Set((forms ?? []).map((f) => f.lexeme_id))]);
  await db.from("lexemes").delete().in("created_by", users);
  for (const id of users) {
    const { data: objects } = await db.storage.from("audio").list(id);
    if (objects?.length) await db.storage.from("audio").remove(objects.map((o) => `${id}/${o.name}`));
    await db.auth.admin.deleteUser(id);
  }
});

describe("submitEntries", () => {
  it("saves rows with running numbers; English and Note are optional", async () => {
    const result = await submitEntries(alice.client, dialectId, [row({ en: "river", note: "Noun" }), row()]);
    if (!result.ok) throw new Error("submit");
    const [a, b] = result.data;
    if (!a.ok || !b.ok) throw new Error("rows");
    expect(b.entryNo).toBe(a.entryNo + 1);
    const { data } = await serviceClient().from("dialect_forms").select("note, lexemes(en)").eq("id", b.formId).single();
    expect(data).toEqual({ note: null, lexemes: { en: null } });
  });

  it("reports an exact repeat per row and still saves the rest", async () => {
    const dz = word();
    const form = word();
    await create(alice, { dz, form, en: "milk" });
    const result = await submitEntries(alice.client, dialectId, [row({ dz, form, en: "milk" }), row()]);
    expect(result).toMatchObject({ ok: true, data: [{ ok: false, error: "exists" }, { ok: true }] });
  });

  it("refuses dialects the contributor isn't assigned to", async () => {
    const outsider = await signedInUser("contributor");
    users.push(outsider.id);
    expect(await submitEntries(outsider.client, dialectId, [row()])).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });
});

describe("findFormMatches", () => {
  it("finds another contributor's entry with the same Tshangla spelling, under any word", async () => {
    const form = word();
    await create(alice, { form, en: "stone" });
    const matches = await findFormMatches(bob.client, dialectId, [`${form}\u0F0D `, "not tibetan"]);
    expect(matches).toEqual([expect.objectContaining({ form, en: "stone", status: "pending", isMine: false })]);
    expect(await findFormMatches(bob.client, dialectId, [])).toEqual([]);
  });
});

describe("findDzMatches", () => {
  it("finds another contributor's entry with the same Dzongkha word, under any spelling", async () => {
    const dz = word();
    const form = word();
    await create(alice, { dz, form, en: "cloud" });
    const matches = await findDzMatches(bob.client, dialectId, [`${dz}\u0F0D `, "not tibetan"]);
    expect(matches).toEqual([expect.objectContaining({ dz, form, en: "cloud", status: "pending", isMine: false })]);
    expect(await findDzMatches(bob.client, dialectId, [])).toEqual([]);
  });
});

describe("findEnMatches", () => {
  it("finds another contributor's entry with the same English, ignoring case and spacing", async () => {
    const dz = word();
    const en = `river ${Math.random().toString(36).slice(2, 8)}`;
    await create(alice, { dz, en });
    const matches = await findEnMatches(bob.client, dialectId, [`  ${en.toUpperCase()} `, ""]);
    expect(matches).toEqual([expect.objectContaining({ dz, en, status: "pending", isMine: false })]);
    expect(await findEnMatches(bob.client, dialectId, ["", "  "])).toEqual([]);
  });

  it("matches on any single word when cells hold several", async () => {
    const tag = Math.random().toString(36).slice(2, 8);
    const dz = word();
    await create(alice, { dz, en: `lake ${tag}, pond ${tag}` });
    const matches = await findEnMatches(bob.client, dialectId, [`POND ${tag} / sea`]);
    expect(matches).toEqual([expect.objectContaining({ dz, enNorm: `pond ${tag}` })]);
    const other = word();
    expect(await findDzMatches(bob.client, dialectId, [`${other}\u0F0D ${dz}`])).toEqual([expect.objectContaining({ dz, dzNorm: dz })]);
  });
});

describe("updateEntryRow", () => {
  it("edits every column of my entry until it's approved; the number stays", async () => {
    const formId = await create(alice, { en: "edit-me" });
    const { data: before } = await serviceClient().from("dialect_forms").select("entry_no").eq("id", formId).single();
    const dz = word();
    const form = word();
    expect(await updateEntryRow(alice.client, formId, { dz, form, en: "edited", note: "adj" })).toEqual({ ok: true, data: { status: "pending" } });
    const { data } = await serviceClient().from("dialect_forms").select("entry_no, form, note, lexemes(dz, en)").eq("id", formId).single();
    expect(data).toEqual({ entry_no: before!.entry_no, form, note: "adj", lexemes: { dz, en: "edited" } });

    expect(await updateEntryRow(bob.client, formId, { dz, form })).toMatchObject({ ok: false, error: { code: "not_found" } });
    await serviceClient().from("dialect_forms").update({ status: "approved" }).eq("id", formId);
    expect(await updateEntryRow(alice.client, formId, { dz, form })).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("a rejected entry is resubmitted by any edit", async () => {
    const formId = await create(alice, { en: "fix-me" });
    await serviceClient().from("dialect_forms").update({ status: "rejected", review_note: "vowel" }).eq("id", formId);
    const result = await updateEntryRow(alice.client, formId, { dz: word(), form: word(), en: "fixed" });
    expect(result).toEqual({ ok: true, data: { status: "pending" } });
  });

  it("refuses turning an entry into an exact copy of another", async () => {
    const dz = word();
    const form = word();
    await create(alice, { dz, form, en: "copy" });
    const other = await create(alice, { en: "other" });
    expect(await updateEntryRow(alice.client, other, { dz, form, en: "copy" })).toMatchObject({
      ok: false,
      error: { code: "conflict", fieldErrors: { form: [expect.any(String)] } },
    });
  });
});

describe("updateEntry / deleteEntry", () => {
  it("lets the owner edit and delete a pending form, but not someone else", async () => {
    const formId = await create(alice, { en: "tree" });

    expect(await updateEntry(bob.client, { formId, form: word() })).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await deleteEntry(bob.client, formId)).toMatchObject({ ok: false, error: { code: "not_found" } });

    const newForm = word();
    expect(await updateEntry(alice.client, { formId, form: newForm, region: "Mongar", note: "adj" })).toEqual({ ok: true, data: undefined });
    const { data: saved } = await serviceClient().from("dialect_forms").select("form, region, note").eq("id", formId).single();
    expect(saved).toEqual({ form: newForm, region: "Mongar", note: "adj" });

    expect(await deleteEntry(alice.client, formId)).toEqual({ ok: true, data: undefined });
  });

  it("can't edit an approved form; editing a rejected one resubmits it", async () => {
    const db = serviceClient();
    const a = await create(alice, { en: "cloud" });
    const b = await create(alice, { en: "rain" });
    await db.from("dialect_forms").update({ status: "approved" }).eq("id", a);
    await db.from("dialect_forms").update({ status: "rejected", review_note: "Check spelling" }).eq("id", b);

    expect(await updateEntry(alice.client, { formId: a, form: word() })).toMatchObject({ ok: false });
    expect(await updateEntry(alice.client, { formId: b, form: word() })).toMatchObject({ ok: true });
    const { data } = await db.from("dialect_forms").select("status, review_note").eq("id", b).single();
    expect(data).toEqual({ status: "pending", review_note: null });
  });
});

describe("audio", () => {
  const clip = () => new Blob([new Uint8Array(2048)], { type: "audio/webm" });

  const newForm = (user: Contributor) => create(user, { en: "audio" });

  it("owner uploads, attaches and plays back; others can't read it while pending", async () => {
    const formId = await newForm(alice);
    const prepared = prepareAudioUpload(alice.id, formId, "audio/webm;codecs=opus");
    if (!prepared.ok) throw new Error("prepare");
    const { error } = await alice.client.storage.from("audio").upload(prepared.data.path, clip(), { contentType: "audio/webm" });
    expect(error).toBeNull();

    expect(await attachAudio(alice.client, alice.id, formId, prepared.data.path)).toEqual({ ok: true, data: undefined });
    expect((await signAudioUrls(alice.client, [prepared.data.path])).get(prepared.data.path)).toMatch(/^http/);
    expect((await signAudioUrls(bob.client, [prepared.data.path])).size).toBe(0);
  });

  it("refuses uploads into someone else's folder and paths that don't match the form", async () => {
    const formId = await newForm(alice);
    const { error } = await bob.client.storage.from("audio").upload(`${alice.id}/${formId}.webm`, clip(), { contentType: "audio/webm" });
    expect(error).not.toBeNull();
    expect(await attachAudio(alice.client, alice.id, formId, `${alice.id}/${formId + 1}.webm`)).toMatchObject({ ok: false });
    expect(await attachAudio(alice.client, alice.id, formId, `${alice.id}/${formId}.webm`)).toMatchObject({
      ok: false, // never uploaded
    });
  });

  it("rejects non-audio and oversized files at the bucket", async () => {
    const formId = await newForm(alice);
    const big = new Blob([new Uint8Array(2 * 1024 * 1024 + 1)], { type: "audio/webm" });
    const { error: sizeError } = await alice.client.storage.from("audio").upload(`${alice.id}/${formId}.webm`, big, { contentType: "audio/webm" });
    expect(sizeError).not.toBeNull();
    const { error: typeError } = await alice.client.storage
      .from("audio")
      .upload(`${alice.id}/${formId}.wav`, new Blob(["x"], { type: "text/plain" }), { contentType: "text/plain" });
    expect(typeError).not.toBeNull();
    expect(prepareAudioUpload(alice.id, formId, "video/mp4")).toMatchObject({ ok: false });
  });

  it("removing audio or deleting the entry removes the clip", async () => {
    for (const how of ["remove", "delete"] as const) {
      const formId = await newForm(alice);
      const path = `${alice.id}/${formId}.webm`;
      await alice.client.storage.from("audio").upload(path, clip(), { contentType: "audio/webm" });
      expect((await attachAudio(alice.client, alice.id, formId, path)).ok).toBe(true);
      const result = how === "remove" ? await removeAudio(alice.client, formId) : await deleteEntry(alice.client, formId);
      expect(result.ok).toBe(true);
      const { data } = await serviceClient().storage.from("audio").list(alice.id, { search: `${formId}.webm` });
      expect(data?.map((o) => o.name)).not.toContain(`${formId}.webm`);
    }
  });
});

describe("listMyEntries", () => {
  it("lists only my forms, newest first, with lexeme, dialect and review note", async () => {
    const firstId = await create(bob, { en: "first", note: "n." });
    const secondId = await create(bob, { en: "second" });
    await serviceClient().from("dialect_forms").update({ status: "rejected", review_note: "Spelling" }).eq("id", firstId);

    const mine = await listMyEntries(bob.client, bob.id);
    const ids = mine.map((e) => e.id);
    expect(ids.indexOf(secondId)).toBeLessThan(ids.indexOf(firstId));
    expect(mine.find((e) => e.id === firstId)).toMatchObject({
      entryNo: expect.any(Number),
      note: "n.",
      en: "first",
      status: "rejected",
      reviewNote: "Spelling",
      dialectName: "Tshangla",
    });
    expect((await listMyEntries(alice.client, alice.id)).map((e) => e.id)).not.toContain(firstId);
  });
});
