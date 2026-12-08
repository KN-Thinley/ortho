import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { attachAudio } from "@/lib/dal/audio";
import { submitEntries } from "@/lib/dal/entries";
import { listPendingForms, mergeLexemes, reviewForm, searchLexemes, updateLexeme } from "@/lib/dal/review";
import { serviceClient, signedInUser, tshanglaId } from "./support";

const letter = () => String.fromCodePoint(0x0f40 + Math.floor(Math.random() * 0x28));
const word = () => `${letter()}${letter()}\u0F0B${letter()}`;
const tag = Math.random().toString(36).slice(2, 8);

type User = Awaited<ReturnType<typeof signedInUser>>;
let admin: User;
let contributor: User;
let dialectId: number;

async function submit(en: string, dz = word()) {
  const r = await submitEntries(contributor.client, dialectId, [{ dz, en: `${en}-${tag}`, form: word() }]);
  if (!r.ok || !r.data[0].ok) throw new Error("setup");
  const formId = r.data[0].formId;
  const { data } = await serviceClient().from("dialect_forms").select("lexeme_id").eq("id", formId).single();
  return { formId, lexemeId: data!.lexeme_id, dz };
}

beforeAll(async () => {
  dialectId = await tshanglaId();
  admin = await signedInUser("admin");
  contributor = await signedInUser("contributor");
  await serviceClient().from("contributor_dialects").insert({ user_id: contributor.id, dialect_id: dialectId });
});

afterAll(async () => {
  const db = serviceClient();
  await db.from("dialect_forms").delete().eq("created_by", contributor.id);
  await db.from("lexemes").delete().eq("created_by", contributor.id);
  for (const u of [admin, contributor]) await db.auth.admin.deleteUser(u.id);
});

describe("review", () => {
  it("a stale queue can't re-review a form", async () => {
    const s = await submit("review-stale");
    await reviewForm(admin.client, { formId: s.formId, decision: "rejected", note: "first" });
    expect(await reviewForm(admin.client, { formId: s.formId, decision: "approved" })).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("lists pending forms oldest first with the contributor's name; reviewing removes them", async () => {
    const a = await submit("review-a");
    const b = await submit("review-b");
    const pending = await listPendingForms(admin.client);
    const ids = pending.map((p) => p.id);
    expect(ids.indexOf(a.formId)).toBeLessThan(ids.indexOf(b.formId));
    expect(pending.find((p) => p.id === a.formId)).toMatchObject({ en: `review-a-${tag}`, contributor: "IT contributor", dialectName: "Tshangla" });

    expect(await reviewForm(admin.client, { formId: a.formId, decision: "approved" })).toEqual({ ok: true, data: undefined });
    expect(await reviewForm(admin.client, { formId: b.formId, decision: "rejected", note: "vowel" })).toEqual({ ok: true, data: undefined });
    expect((await listPendingForms(admin.client)).map((p) => p.id)).not.toContain(a.formId);
  });

  it("contributors only ever see their own pending forms, and cannot review", async () => {
    const c = await submit("review-c");
    const other = await signedInUser("contributor");
    try {
      expect((await listPendingForms(other.client)).map((p) => p.id)).not.toContain(c.formId);
    } finally {
      await serviceClient().auth.admin.deleteUser(other.id);
    }
    expect(await reviewForm(contributor.client, { formId: c.formId, decision: "approved" })).toMatchObject({ ok: false, error: { code: "forbidden" } });
  });
});

describe("lexemes", () => {
  it("searches by Dzongkha or English and counts forms", async () => {
    const x = await submit("lex-search");
    const byEn = await searchLexemes(admin.client, `LEX-SEARCH-${tag}`);
    expect(byEn).toEqual([expect.objectContaining({ id: x.lexemeId, formCount: 1 })]);
    expect((await searchLexemes(admin.client, x.dz)).map((l) => l.id)).toContain(x.lexemeId);
    expect(await searchLexemes(admin.client, "%*_")).toBeInstanceOf(Array);
  });

  it("finds Dzongkha substrings with pasted spacing, tsheg variants, and trailing punctuation", async () => {
    const x = await submit("lex-dz-search", "རྫོང་ཁ");
    for (const query of ["རྫོང", "རྫོང་ཁ", "  རྫོང་\u200Bཁ།  ", "རྫོང\u0F0Cཁ་", "རྫོང་ཁ".normalize("NFD")]) {
      const matches = await searchLexemes(admin.client, query);
      expect(matches.map((row) => row.id)).toContain(x.lexemeId);
    }
    expect((await searchLexemes(admin.client, "མི་འདྲ་བ")).map((row) => row.id)).not.toContain(x.lexemeId);
  });

  it("edits a lexeme, refusing a clash with another one", async () => {
    const x = await submit("lex-edit-x");
    const y = await submit("lex-edit-y");
    const newDz = word();
    expect(await updateLexeme(admin.client, { lexemeId: x.lexemeId, dz: newDz, en: `lex-edit-x-${tag}`, partOfSpeech: "verb" })).toEqual({ ok: true, data: undefined });
    expect(await updateLexeme(admin.client, { lexemeId: y.lexemeId, dz: newDz, en: `lex-edit-x-${tag}` })).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect(await updateLexeme(contributor.client, { lexemeId: y.lexemeId, dz: newDz, en: "nope" })).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("merges one lexeme into another", async () => {
    const x = await submit("lex-merge-x");
    const y = await submit("lex-merge-y");
    expect(await mergeLexemes(admin.client, x.lexemeId, y.lexemeId)).toEqual({ ok: true, data: { moved: 1, dropped: 0 } });
    const { data } = await serviceClient().from("dialect_forms").select("lexeme_id").eq("id", x.formId).single();
    expect(data!.lexeme_id).toBe(y.lexemeId);
    expect(await mergeLexemes(admin.client, x.lexemeId, y.lexemeId)).toMatchObject({ ok: false, error: { code: "not_found" } });
  });

  it("a merge keeps the approved copy of a shared form and deletes the dropped copy's clip", async () => {
    const form = word();
    const make = async (en: string) => {
      const r = await submitEntries(contributor.client, dialectId, [{ dz: word(), en: `${en}-${tag}`, form }]);
      if (!r.ok || !r.data[0].ok) throw new Error("setup");
      const formId = r.data[0].formId;
      const { data } = await serviceClient().from("dialect_forms").select("lexeme_id").eq("id", formId).single();
      return { formId, lexemeId: data!.lexeme_id };
    };
    const source = await make("lex-clip-src");
    const target = await make("lex-clip-tgt");
    const path = `${contributor.id}/${target.formId}.webm`;
    const { error } = await contributor.client.storage
      .from("audio")
      .upload(path, new Blob([new Uint8Array(64)], { type: "audio/webm" }), { contentType: "audio/webm" });
    expect(error).toBeNull();
    expect(await attachAudio(contributor.client, contributor.id, target.formId, path)).toEqual({ ok: true, data: undefined });
    await reviewForm(admin.client, { formId: source.formId, decision: "approved" });
    await reviewForm(admin.client, { formId: target.formId, decision: "rejected", note: "x" });

    expect(await mergeLexemes(admin.client, source.lexemeId, target.lexemeId)).toEqual({ ok: true, data: { moved: 1, dropped: 1 } });
    const { data: kept } = await serviceClient().from("dialect_forms").select("status, lexeme_id").eq("id", source.formId).single();
    expect(kept).toEqual({ status: "approved", lexeme_id: target.lexemeId });
    const { data: files } = await serviceClient().storage.from("audio").list(contributor.id, { search: `${target.formId}.webm` });
    expect(files).toEqual([]);
  });
});
