"use server";

import { revalidatePath } from "next/cache";
import { fail, failValidation, type ActionResult } from "@/lib/action-result";
import { attachAudio, prepareAudioUpload, removeAudio } from "@/lib/dal/audio";
import {
  deleteEntry,
  submitEntry,
  suggestLexemes,
  updateEntry,
  type LexemeSuggestion,
  type SubmitResult,
} from "@/lib/dal/entries";
import { requireUser } from "@/lib/dal/session";
import { entryFormValues, entrySchema, formIdSchema, updateEntrySchema } from "@/lib/entries/schemas";
import { createClient } from "@/lib/supabase/server";
import { t } from "@/messages";

const MY_ENTRIES = "/entries";

export async function suggestLexemesAction(query: string): Promise<LexemeSuggestion[]> {
  await requireUser();
  if (typeof query !== "string" || query.length > 200) return [];
  return suggestLexemes(await createClient(), query);
}

export async function createEntryAction(
  _prev: ActionResult<SubmitResult> | null,
  formData: FormData,
): Promise<ActionResult<SubmitResult>> {
  await requireUser();
  const parsed = entrySchema.safeParse(entryFormValues(formData));
  if (!parsed.success) return failValidation(parsed.error, t("common.checkForm"));

  const result = await submitEntry(await createClient(), parsed.data);
  if (result.ok && result.data.status === "created") revalidatePath(MY_ENTRIES);
  return result;
}

export async function updateEntryAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  await requireUser();
  const parsed = updateEntrySchema.safeParse(entryFormValues(formData));
  if (!parsed.success) return failValidation(parsed.error, t("common.checkForm"));

  const result = await updateEntry(await createClient(), parsed.data);
  if (result.ok) revalidatePath(MY_ENTRIES);
  return result;
}

export async function deleteEntryAction(formId: number): Promise<ActionResult> {
  await requireUser();
  const id = formIdSchema.safeParse(formId);
  if (!id.success) return fail("validation", t("common.error"));

  const result = await deleteEntry(await createClient(), id.data);
  if (result.ok) revalidatePath(MY_ENTRIES);
  return result;
}

export async function prepareAudioUploadAction(formId: number, mime: string): Promise<ActionResult<{ path: string }>> {
  const me = await requireUser();
  const id = formIdSchema.safeParse(formId);
  if (!id.success || typeof mime !== "string") return fail("validation", t("common.error"));
  return prepareAudioUpload(me.id, id.data, mime);
}

export async function attachAudioAction(formId: number, path: string): Promise<ActionResult> {
  const me = await requireUser();
  const id = formIdSchema.safeParse(formId);
  if (!id.success || typeof path !== "string") return fail("validation", t("common.error"));
  const result = await attachAudio(await createClient(), me.id, id.data, path);
  if (result.ok) revalidatePath(MY_ENTRIES);
  return result;
}

export async function removeAudioAction(formId: number): Promise<ActionResult> {
  await requireUser();
  const id = formIdSchema.safeParse(formId);
  if (!id.success) return fail("validation", t("common.error"));
  const result = await removeAudio(await createClient(), id.data);
  if (result.ok) revalidatePath(MY_ENTRIES);
  return result;
}
