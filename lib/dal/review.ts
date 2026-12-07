import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fail, ok, type ActionResult } from "@/lib/action-result";
import { removeObject } from "@/lib/dal/audio";
import { normalizeDz, normalizeEn } from "@/lib/dz/normalize";
import { isTibetanText } from "@/lib/dz/validate";
import type { PartOfSpeech } from "@/lib/entries/schemas";
import type { LexemeInput, ReviewInput } from "@/lib/review/schemas";
import type { Database } from "@/lib/supabase/database.types";
import { t } from "@/messages";

type Db = SupabaseClient<Database>;
type PgError = { code?: string } | null;

export const REVIEW_LIMIT = 100;
export const LEXEME_LIMIT = 50;

export type ReviewItem = {
  id: number;
  entryNo: number;
  form: string;
  note: string | null;
  region: string | null;
  createdAt: string;
  audioPath: string | null;
  dialectName: string;
  dz: string;
  en: string | null;
  partOfSpeech: PartOfSpeech | null;
  contributor: string;
};

/** Pending forms, oldest first. Admin only (RLS). */
export async function listPendingForms(db: Db): Promise<ReviewItem[]> {
  const { data, error } = await db
    .from("dialect_forms")
    .select(
      "id, entry_no, form, note, region, created_at, audio_path, dialects(name_en), lexemes(dz, en, part_of_speech), contributor:profiles!dialect_forms_created_by_fkey(display_name)",
    )
    .eq("status", "pending")
    .order("created_at")
    .order("id")
    .limit(REVIEW_LIMIT);
  if (error) throw error;
  return data.map((f) => ({
    id: f.id,
    entryNo: f.entry_no,
    form: f.form,
    note: f.note,
    region: f.region,
    createdAt: f.created_at,
    audioPath: f.audio_path,
    dialectName: f.dialects.name_en,
    dz: f.lexemes.dz,
    en: f.lexemes.en,
    partOfSpeech: f.lexemes.part_of_speech,
    contributor: f.contributor.display_name,
  }));
}

function adminFailure<T>(error: PgError, gone: string): ActionResult<T> {
  switch (error?.code) {
    case "42501":
      return fail("forbidden", t("common.error"));
    case "P0002":
      return fail("not_found", gone);
    case "22023":
      return fail("validation", t("common.checkForm"));
    case "23505":
      return fail("conflict", t("common.checkForm"), { dz: [t("lexemes.errors.exists")] });
    default:
      return fail("server", t("common.error"));
  }
}

export async function reviewForm(db: Db, input: ReviewInput): Promise<ActionResult> {
  const { error } = await db.rpc("review_form", {
    p_form: input.formId,
    p_decision: input.decision,
    p_note: input.note,
  });
  return error ? adminFailure(error, t("review.errors.gone")) : ok(undefined);
}

export type LexemeRow = { id: number; dz: string; en: string | null; partOfSpeech: PartOfSpeech | null; formCount: number };

/** Lexemes matching Dzongkha (prefix-insensitive substring) or English text. Admin view. */
export async function searchLexemes(db: Db, query: string): Promise<LexemeRow[]> {
  let q = db
    .from("lexemes")
    .select("id, dz, en, part_of_speech, dialect_forms(count)")
    .order("dz_norm")
    .order("en_norm")
    .limit(LEXEME_LIMIT);
  const dz = normalizeDz(query);
  if (dz && isTibetanText(dz)) {
    q = q.like("dz_norm", `%${dz}%`);
  } else {
    // Drop pattern characters rather than escaping them: PostgREST also treats * as a wildcard.
    const en = normalizeEn(query).replace(/[%_*\\]/g, "");
    if (en) q = q.like("en_norm", `%${en}%`);
  }
  const { data, error } = await q;
  if (error) throw error;
  return data.map((l) => ({
    id: l.id,
    dz: l.dz,
    en: l.en,
    partOfSpeech: l.part_of_speech,
    formCount: l.dialect_forms[0]?.count ?? 0,
  }));
}

export async function updateLexeme(db: Db, input: LexemeInput): Promise<ActionResult> {
  const { data, error } = await db
    .from("lexemes")
    .update({ dz: input.dz, en: input.en ?? null, part_of_speech: input.partOfSpeech ?? null })
    .eq("id", input.lexemeId)
    .select("id");
  if (error) return adminFailure(error, t("lexemes.errors.gone"));
  if (!data.length) return fail("not_found", t("lexemes.errors.gone"));
  return ok(undefined);
}

export async function mergeLexemes(
  db: Db,
  sourceId: number,
  targetId: number,
): Promise<ActionResult<{ moved: number; dropped: number }>> {
  const { data, error } = await db.rpc("merge_lexemes", { p_source: sourceId, p_target: targetId });
  if (error) return adminFailure(error, t("lexemes.errors.gone"));
  const row = data[0];
  // Clips of dropped forms are no longer referenced by any row.
  await Promise.all(row.dropped_audio.map((path) => removeObject(db, path)));
  return ok({ moved: row.moved, dropped: row.dropped });
}
