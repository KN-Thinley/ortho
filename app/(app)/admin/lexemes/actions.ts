"use server";

import { revalidatePath } from "next/cache";
import { fail, failValidation, type ActionResult } from "@/lib/action-result";
import { mergeLexemes, searchLexemes, updateLexeme, type LexemeRow } from "@/lib/dal/review";
import { requireAdmin } from "@/lib/dal/session";
import { lexemeSchema, mergeSchema } from "@/lib/review/schemas";
import { createClient } from "@/lib/supabase/server";
import { t } from "@/messages";

const PATH = "/admin/lexemes";

export async function searchLexemesAction(query: string): Promise<LexemeRow[]> {
  await requireAdmin();
  if (typeof query !== "string" || query.length > 200) return [];
  return searchLexemes(await createClient(), query);
}

export async function updateLexemeAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  await requireAdmin();
  const parsed = lexemeSchema.safeParse({
    lexemeId: formData.get("lexemeId"),
    dz: formData.get("dz"),
    en: formData.get("en"),
    partOfSpeech: formData.get("partOfSpeech"),
  });
  if (!parsed.success) return failValidation(parsed.error, t("common.checkForm"));
  const result = await updateLexeme(await createClient(), parsed.data);
  revalidatePath(PATH);
  return result;
}

export async function mergeLexemesAction(
  sourceId: number,
  targetId: number,
): Promise<ActionResult<{ moved: number; dropped: number }>> {
  await requireAdmin();
  const parsed = mergeSchema.safeParse({ sourceId, targetId });
  if (!parsed.success) return fail("validation", t("lexemes.errors.sameWord"));
  const result = await mergeLexemes(await createClient(), parsed.data.sourceId, parsed.data.targetId);
  revalidatePath(PATH);
  return result;
}
