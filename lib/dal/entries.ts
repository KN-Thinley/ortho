import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { removeObject } from "@/lib/dal/audio";
import { normalizeDz } from "@/lib/dz/normalize";
import { isTibetanText } from "@/lib/dz/validate";
import type { EntryInput, PartOfSpeech, UpdateEntryInput } from "@/lib/entries/schemas";
import type { Database } from "@/lib/supabase/database.types";
import { t } from "@/messages";

type Db = SupabaseClient<Database>;
type FormStatus = Database["public"]["Enums"]["form_status"];
type PgError = { code?: string } | null;

export type LexemeSuggestion = { id: number; dz: string; en: string; partOfSpeech: PartOfSpeech | null };
export type Duplicate = {
  lexemeId: number;
  dz: string;
  en: string;
  form: string;
  region: string | null;
  status: FormStatus;
  isMine: boolean;
};
export type SubmitResult = { status: "created"; formId: number } | { status: "duplicates"; duplicates: Duplicate[] };

const SUGGESTION_LIMIT = 8;

/** Existing lexemes whose normalized Dzongkha starts with the query. */
export async function suggestLexemes(db: Db, query: string): Promise<LexemeSuggestion[]> {
  const q = normalizeDz(query);
  // Tibetan-only input can't contain LIKE wildcards, so no escaping is needed.
  if (!q || !isTibetanText(q)) return [];
  const { data, error } = await db
    .from("lexemes")
    .select("id, dz, en, part_of_speech")
    .like("dz_norm", `${q}%`)
    .order("dz_norm")
    .order("en_norm")
    .limit(SUGGESTION_LIMIT);
  if (error) throw error;
  return data.map((l) => ({ id: l.id, dz: l.dz, en: l.en, partOfSpeech: l.part_of_speech }));
}

async function findDuplicates(db: Db, input: EntryInput, dz: string): Promise<Duplicate[]> {
  const { data, error } = await db.rpc("find_duplicates", {
    p_dialect_id: input.dialectId,
    p_dz: dz,
    p_form: input.form,
  });
  if (error) throw error;
  return data.map((d) => ({
    lexemeId: d.lexeme_id,
    dz: d.dz,
    en: d.en,
    form: d.form,
    region: d.region,
    status: d.status,
    isMine: d.is_mine,
  }));
}

function entryFailure<T>(error: PgError): ActionResult<T> {
  switch (error?.code) {
    case "23505":
      return fail("conflict", t("common.checkForm"), { form: [t("entries.errors.exists")] });
    case "42501":
      return fail("forbidden", t("entries.errors.notAllowed"));
    case "P0002":
      return fail("not_found", t("entries.errors.lexemeGone"));
    case "22023":
      return fail("validation", t("common.checkForm"), { en: [t("entries.errors.meaningRequired")] });
    default:
      return fail("server", t("common.error"));
  }
}

/**
 * Saves a new form. Unless the caller confirmed, likely duplicates (same
 * Dzongkha word and form in this dialect, any region) are returned instead.
 */
export async function submitEntry(db: Db, input: EntryInput): Promise<ActionResult<SubmitResult>> {
  if (!input.confirmDuplicate) {
    let dz = input.dz;
    if (input.lexemeId) {
      const { data } = await db.from("lexemes").select("dz").eq("id", input.lexemeId).maybeSingle();
      if (!data) return fail("not_found", t("entries.errors.lexemeGone"));
      dz = data.dz;
    }
    const duplicates = await findDuplicates(db, input, dz!);
    if (duplicates.length) return ok({ status: "duplicates", duplicates });
  }

  const { data, error } = await db.rpc("submit_entry", {
    p_dialect_id: input.dialectId,
    p_form: input.form,
    p_region: input.region,
    p_lexeme_id: input.lexemeId,
    p_dz: input.lexemeId ? undefined : input.dz,
    p_en: input.lexemeId ? undefined : input.en,
    p_part_of_speech: input.lexemeId ? undefined : input.partOfSpeech,
  });
  if (error) return entryFailure(error);
  return ok({ status: "created", formId: data });
}

/** Owner edit of a pending (or rejected → resubmitted) form. RLS decides. */
export async function updateEntry(db: Db, input: UpdateEntryInput): Promise<ActionResult> {
  const { data, error } = await db
    .from("dialect_forms")
    .update({ form: input.form, region: input.region ?? null })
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
