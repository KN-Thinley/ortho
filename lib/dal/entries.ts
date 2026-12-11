import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { removeObject } from "@/lib/dal/audio";
import { dzTerms, enTerms } from "@/lib/dz/normalize";
import { isTibetanText } from "@/lib/dz/validate";
import type { EntryRow, PartOfSpeech, UpdateEntryInput } from "@/lib/entries/schemas";
import type { Database } from "@/lib/supabase/database.types";
import { t } from "@/messages";

type Db = SupabaseClient<Database>;
type FormStatus = Database["public"]["Enums"]["form_status"];
type PgError = { code?: string } | null;

/** Per input row, in order: saved with its number, or why not. */
export type RowOutcome = { ok: true; formId: number; entryNo: number } | { ok: false; error: "exists" | "invalid" };

/** An existing entry with the same spelling. Never says who submitted it. */
export type FormMatch = {
  formNorm: string;
  entryNo: number;
  dz: string;
  en: string | null;
  form: string;
  status: FormStatus;
  isMine: boolean;
};

/** An existing entry whose word has the same Dzongkha. Never says who submitted it. */
export type DzMatch = Omit<FormMatch, "formNorm"> & { dzNorm: string };

/** An existing entry whose word has the same English. Never says who submitted it. */
export type EnMatch = Omit<FormMatch, "formNorm"> & { enNorm: string };

function entryFailure<T>(error: PgError): ActionResult<T> {
  switch (error?.code) {
    case "23505":
      return fail("conflict", t("common.checkForm"), { form: [t("entries.errors.exists")] });
    case "42501":
      return fail("forbidden", t("entries.errors.notAllowed"));
    case "22023":
      return fail("validation", t("common.checkForm"));
    default:
      return fail("server", t("common.error"));
  }
}

/** Saves validated rows; each row succeeds or fails on its own. */
export async function submitEntries(db: Db, dialectId: number, rows: EntryRow[]): Promise<ActionResult<RowOutcome[]>> {
  const { data, error } = await db.rpc("submit_entries", {
    p_dialect_id: dialectId,
    p_rows: rows.map((r) => ({ dz: r.dz, form: r.form, en: r.en ?? null, note: r.note ?? null })),
  });
  if (error) return entryFailure(error);
  const outcomes: RowOutcome[] = rows.map(() => ({ ok: false, error: "invalid" }));
  for (const r of data) {
    outcomes[r.idx] = r.error
      ? { ok: false, error: r.error === "exists" ? "exists" : "invalid" }
      : { ok: true, formId: r.form_id, entryNo: r.entry_no };
  }
  return ok(outcomes);
}

/** Existing entries in this dialect sharing any word of these spellings (normalized, see dzTerms). */
export async function findFormMatches(db: Db, dialectId: number, forms: string[]): Promise<FormMatch[]> {
  const spellings = [...new Set(forms.flatMap(dzTerms))].filter(isTibetanText);
  if (!spellings.length) return [];
  const { data, error } = await db.rpc("find_form_matches", { p_dialect_id: dialectId, p_forms: spellings });
  if (error) throw error;
  return data.map((m) => ({
    formNorm: m.form_norm,
    entryNo: m.entry_no,
    dz: m.dz,
    en: m.en,
    form: m.form,
    status: m.status,
    isMine: m.is_mine,
  }));
}

/** Existing entries in this dialect whose Dzongkha shares any word with these (normalized, see dzTerms). */
export async function findDzMatches(db: Db, dialectId: number, words: string[]): Promise<DzMatch[]> {
  const normalized = [...new Set(words.flatMap(dzTerms))].filter(isTibetanText);
  if (!normalized.length) return [];
  const { data, error } = await db.rpc("find_dz_matches", { p_dialect_id: dialectId, p_words: normalized });
  if (error) throw error;
  return data.map((m) => ({
    dzNorm: m.dz_norm,
    entryNo: m.entry_no,
    dz: m.dz,
    en: m.en,
    form: m.form,
    status: m.status,
    isMine: m.is_mine,
  }));
}

/** Existing entries in this dialect whose English shares any word with these (normalized, see enTerms). */
export async function findEnMatches(db: Db, dialectId: number, texts: string[]): Promise<EnMatch[]> {
  const normalized = [...new Set(texts.flatMap(enTerms))];
  if (!normalized.length) return [];
  const { data, error } = await db.rpc("find_en_matches", { p_dialect_id: dialectId, p_texts: normalized });
  if (error) throw error;
  return data.map((m) => ({
    enNorm: m.en_norm,
    entryNo: m.entry_no,
    dz: m.dz,
    en: m.en,
    form: m.form,
    status: m.status,
    isMine: m.is_mine,
  }));
}

/**
 * Owner edit of a row in the entry table (pending, or rejected → resubmitted).
 * The entry moves to the word matching its Dzongkha + English; shared words
 * are never edited. Returns the status afterwards.
 */
export async function updateEntryRow(db: Db, formId: number, row: EntryRow): Promise<ActionResult<{ status: FormStatus }>> {
  const { data, error } = await db.rpc("update_entry", {
    p_form_id: formId,
    p_dz: row.dz,
    p_form: row.form,
    p_en: row.en,
    p_note: row.note,
  });
  if (error?.code === "P0002") return fail("not_found", t("entries.errors.notEditable"));
  if (error) return entryFailure(error);
  return ok({ status: data[0].status });
}

/** Owner edit of a pending (or rejected → resubmitted) form. RLS decides. */
export async function updateEntry(db: Db, input: UpdateEntryInput): Promise<ActionResult> {
  const { data, error } = await db
    .from("dialect_forms")
    .update({ form: input.form, region: input.region ?? null, note: input.note ?? null })
    .eq("id", input.formId)
    .select("id");
  if (error) return entryFailure(error);
  if (!data.length) return fail("not_found", t("entries.errors.notEditable"));
  return ok(undefined);
}

export async function deleteEntry(db: Db, formId: number): Promise<ActionResult> {
  const { data, error } = await db.from("dialect_forms").delete().eq("id", formId).select("id, audio_path");
  if (error) return entryFailure(error);
  if (!data.length) return fail("not_found", t("entries.errors.notEditable"));
  // After the row is gone, storage RLS lets the owner remove the clip.
  if (data[0].audio_path) await removeObject(db, data[0].audio_path);
  return ok(undefined);
}

export type MyEntry = {
  id: number;
  dialectId: number;
  entryNo: number;
  form: string;
  region: string | null;
  note: string | null;
  status: FormStatus;
  reviewNote: string | null;
  audioPath: string | null;
  createdAt: string;
  dialectName: string;
  dz: string;
  en: string | null;
  partOfSpeech: PartOfSpeech | null;
};

const MY_ENTRIES_LIMIT = 500;

/** The user's own forms, newest first. */
export async function listMyEntries(db: Db, userId: string): Promise<MyEntry[]> {
  const { data, error } = await db
    .from("dialect_forms")
    .select(
      "id, dialect_id, entry_no, form, region, note, status, review_note, audio_path, created_at, dialects(name_en), lexemes(dz, en, part_of_speech)",
    )
    .eq("created_by", userId)
    .order("created_at", { ascending: false })
    .order("entry_no", { ascending: false })
    .limit(MY_ENTRIES_LIMIT);
  if (error) throw error;
  return data.map((f) => ({
    id: f.id,
    dialectId: f.dialect_id,
    entryNo: f.entry_no,
    form: f.form,
    region: f.region,
    note: f.note,
    status: f.status,
    reviewNote: f.review_note,
    audioPath: f.audio_path,
    createdAt: f.created_at,
    dialectName: f.dialects.name_en,
    dz: f.lexemes.dz,
    en: f.lexemes.en,
    partOfSpeech: f.lexemes.part_of_speech,
  }));
}
