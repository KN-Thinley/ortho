import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { attachAudio, prepareAudioUpload, removeAudio, signAudioUrls } from "@/lib/dal/audio";
import { deleteEntry, listMyEntries, submitEntry, suggestLexemes, updateEntry } from "@/lib/dal/entries";
import type { EntryInput } from "@/lib/entries/schemas";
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

const entry = (over: Partial<EntryInput>): EntryInput => ({
  dialectId,
  form: word(),
  confirmDuplicate: false,
  ...over,
});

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

describe("submitEntry", () => {
  it("creates a lexeme and a pending form, then suggests the lexeme by prefix", async () => {
    const dz = word(3);
    const result = await submitEntry(alice.client, entry({ dz, en: "river", partOfSpeech: "noun" }));
    expect(result).toMatchObject({ ok: true, data: { status: "created" } });

    const prefix = dz.split("\u0F0B")[0];
    const suggestions = await suggestLexemes(bob.client, prefix);
    expect(suggestions).toContainEqual(expect.objectContaining({ dz, en: "river", partOfSpeech: "noun" }));
  });

  it("ignores non-Dzongkha suggestion queries", async () => {
    expect(await suggestLexemes(alice.client, "river%")).toEqual([]);
  });

  it("warns about another contributor's duplicate, then saves when confirmed", async () => {
    const dz = word();
    const form = word();
    await submitEntry(alice.client, entry({ dz, en: "stone", form }));

    const warned = await submitEntry(bob.client, entry({ dz, en: "rock", form, region: "Kanglung" }));
    expect(warned).toMatchObject({
      ok: true,
      data: { status: "duplicates", duplicates: [{ dz, en: "stone", form, status: "pending", isMine: false }] },
    });

    const saved = await submitEntry(bob.client, entry({ dz, en: "rock", form, region: "Kanglung", confirmDuplicate: true }));
    expect(saved).toMatchObject({ ok: true, data: { status: "created" } });
  });

  it("checks duplicates for an existing lexeme chosen by id", async () => {
    const dz = word();
    const form = word();
    const first = await submitEntry(alice.client, entry({ dz, en: "salt", form }));
    if (!first.ok || first.data.status !== "created") throw new Error("setup");
    const { data } = await serviceClient().from("dialect_forms").select("lexeme_id").eq("id", first.data.formId).single();

    const again = await submitEntry(bob.client, entry({ lexemeId: data!.lexeme_id, form }));
    expect(again).toMatchObject({ ok: true, data: { status: "duplicates" } });
  });

  it("reports the exact same variant as a field error", async () => {
    const dz = word();
    const form = word();
    await submitEntry(alice.client, entry({ dz, en: "milk", form }));
    const result = await submitEntry(alice.client, entry({ dz, en: "milk", form, confirmDuplicate: true }));
    expect(result).toMatchObject({ ok: false, error: { code: "conflict", fieldErrors: { form: [expect.any(String)] } } });
  });

  it("refuses dialects the contributor isn't assigned to", async () => {
    const outsider = await signedInUser("contributor");
    users.push(outsider.id);
    const result = await submitEntry(outsider.client, entry({ dz: word(), en: "nope", confirmDuplicate: true }));
    expect(result).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });
});

describe("updateEntry / deleteEntry", () => {
  it("lets the owner edit and delete a pending form, but not someone else", async () => {
    const created = await submitEntry(alice.client, entry({ dz: word(), en: "tree" }));
    if (!created.ok || created.data.status !== "created") throw new Error("setup");
    const formId = created.data.formId;

    expect(await updateEntry(bob.client, { formId, form: word() })).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await deleteEntry(bob.client, formId)).toMatchObject({ ok: false, error: { code: "not_found" } });

    const newForm = word();
    expect(await updateEntry(alice.client, { formId, form: newForm, region: "Mongar" })).toEqual({ ok: true, data: undefined });
    const { data: row } = await serviceClient().from("dialect_forms").select("form, region").eq("id", formId).single();
    expect(row).toEqual({ form: newForm, region: "Mongar" });

    expect(await deleteEntry(alice.client, formId)).toEqual({ ok: true, data: undefined });
  });

  it("can't edit an approved form; editing a rejected one resubmits it", async () => {
    const db = serviceClient();
    const a = await submitEntry(alice.client, entry({ dz: word(), en: "cloud" }));
    const b = await submitEntry(alice.client, entry({ dz: word(), en: "rain" }));
    if (!a.ok || a.data.status !== "created" || !b.ok || b.data.status !== "created") throw new Error("setup");
    await db.from("dialect_forms").update({ status: "approved" }).eq("id", a.data.formId);
    await db.from("dialect_forms").update({ status: "rejected", review_note: "Check spelling" }).eq("id", b.data.formId);

    expect(await updateEntry(alice.client, { formId: a.data.formId, form: word() })).toMatchObject({ ok: false });
    expect(await updateEntry(alice.client, { formId: b.data.formId, form: word() })).toMatchObject({ ok: true });
    const { data } = await db.from("dialect_forms").select("status, review_note").eq("id", b.data.formId).single();
    expect(data).toEqual({ status: "pending", review_note: null });
  });
});

describe("audio", () => {
  const clip = () => new Blob([new Uint8Array(2048)], { type: "audio/webm" });

  async function newForm(user: Contributor) {
    const r = await submitEntry(user.client, entry({ dz: word(), en: "audio" }));
    if (!r.ok || r.data.status !== "created") throw new Error("setup");
    return r.data.formId;
  }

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
    const first = await submitEntry(bob.client, entry({ dz: word(), en: "first" }));
    const second = await submitEntry(bob.client, entry({ dz: word(), en: "second" }));
    if (!first.ok || first.data.status !== "created" || !second.ok || second.data.status !== "created") throw new Error("setup");
    const firstId = first.data.formId;
    const secondId = second.data.formId;
    await serviceClient().from("dialect_forms").update({ status: "rejected", review_note: "Spelling" }).eq("id", firstId);

    const mine = await listMyEntries(bob.client, bob.id);
    const ids = mine.map((e) => e.id);
    expect(ids.indexOf(secondId)).toBeLessThan(ids.indexOf(firstId));
    expect(mine.find((e) => e.id === firstId)).toMatchObject({
      en: "first",
      status: "rejected",
      reviewNote: "Spelling",
      dialectName: "Tshangla",
    });
    expect((await listMyEntries(alice.client, alice.id)).map((e) => e.id)).not.toContain(firstId);
  });
});
