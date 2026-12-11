"use server";

import { revalidatePath } from "next/cache";
import { fail, failValidation, ok, type ActionResult } from "@/lib/action-result";
import { attachAudio, prepareAudioUpload, removeAudio } from "@/lib/dal/audio";
import {
  deleteEntry,
  findDzMatches,
  findEnMatches,
  findFormMatches,
  submitEntries,
  updateEntry,
  updateEntryRow,
  type DzMatch,
  type EnMatch,
  type FormMatch,
  type RowOutcome,
} from "@/lib/dal/entries";
import { requireUser } from "@/lib/dal/session";
import {
  dialectIdSchema,
  entryFormValues,
  entryRowSchema,
  formIdSchema,
  MAX_ROWS,
  updateEntrySchema,
  validateEntryRows,
} from "@/lib/entries/schemas";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";
import { t } from "@/messages";

type FormStatus = Database["public"]["Enums"]["form_status"];

const MY_ENTRIES = "/entries";
const ADD_WORD = "/entries/new";

/** Both pages list my entries; drop their cached copies after a change. */
function refreshMyEntries() {
  revalidatePath(MY_ENTRIES);
  revalidatePath(ADD_WORD);
}

/** Existing entries with these spellings, for the "already exists" warning; null if the check failed. */
export async function checkFormsAction(dialectId: number, forms: string[]): Promise<FormMatch[] | null> {
  await requireUser();
  const dialect = dialectIdSchema.safeParse(dialectId);
  if (!dialect.success || !Array.isArray(forms) || forms.length > MAX_ROWS) return [];
  const spellings = forms.filter((f): f is string => typeof f === "string" && f.length <= 200);
  try {
    return await findFormMatches(await createClient(), dialect.data, spellings);
  } catch {
    return null; // a warning only: the table retries, and never blocks entry over it
  }
}

/** Existing entries with these Dzongkha words, for the "already exists" warning; null if the check failed. */
export async function checkDzAction(dialectId: number, words: string[]): Promise<DzMatch[] | null> {
  await requireUser();
  const dialect = dialectIdSchema.safeParse(dialectId);
  if (!dialect.success || !Array.isArray(words) || words.length > MAX_ROWS) return [];
  const valid = words.filter((w): w is string => typeof w === "string" && w.length <= 200);
  try {
    return await findDzMatches(await createClient(), dialect.data, valid);
  } catch {
    return null; // a warning only: the table retries, and never blocks entry over it
  }
}

/** Existing entries with these English texts, for the "already exists" warning; null if the check failed. */
export async function checkEnAction(dialectId: number, texts: string[]): Promise<EnMatch[] | null> {
  await requireUser();
  const dialect = dialectIdSchema.safeParse(dialectId);
  if (!dialect.success || !Array.isArray(texts) || texts.length > MAX_ROWS) return [];
  const valid = texts.filter((v): v is string => typeof v === "string" && v.length <= 200);
  try {
    return await findEnMatches(await createClient(), dialect.data, valid);
  } catch {
    return null; // a warning only: the table retries, and never blocks entry over it
  }
}

/** Per input row: field errors, or the save outcome. */
export type RowResult = { ok: true; formId: number; entryNo: number } | { ok: false; fieldErrors: Record<string, string[]> };

/** Saves the rows that are valid; the rest come back with field errors. */
export async function createEntriesAction(dialectId: number, rows: unknown[]): Promise<ActionResult<RowResult[]>> {
  await requireUser();
  const dialect = dialectIdSchema.safeParse(dialectId);
  if (!dialect.success || !Array.isArray(rows) || rows.length === 0 || rows.length > MAX_ROWS) {
    return fail("validation", t("common.error"));
  }

  const { valid, invalid } = validateEntryRows(rows);
  const results: RowResult[] = [];
  invalid.forEach((fieldErrors, index) => (results[index] = { ok: false, fieldErrors }));

  if (valid.length) {
    const saved = await submitEntries(await createClient(), dialect.data, valid.map((v) => v.row));
    if (!saved.ok) {
      // Nothing was saved; keep the row errors found above and put the reason on the other rows.
      for (const v of valid) results[v.index] = { ok: false, fieldErrors: { _row: [saved.error.message] } };
      return ok(results);
    }
    saved.data.forEach((outcome: RowOutcome, i) => {
      results[valid[i].index] = outcome.ok
        ? outcome
        : { ok: false, fieldErrors: outcome.error === "exists" ? { form: [t("entries.errors.exists")] } : { _row: [t("entries.errors.rowInvalid")] } };
    });
    if (saved.data.some((o) => o.ok)) refreshMyEntries();
  }
  return ok(results);
}

/** Saves an edited row of the entry table. */
export async function updateEntryRowAction(formId: number, row: unknown): Promise<ActionResult<{ status: FormStatus }>> {
  await requireUser();
  const id = formIdSchema.safeParse(formId);
  if (!id.success) return fail("validation", t("common.error"));
  const parsed = entryRowSchema.safeParse(row);
  if (!parsed.success) return failValidation(parsed.error, t("common.checkForm"));
  const result = await updateEntryRow(await createClient(), id.data, parsed.data);
  if (result.ok) refreshMyEntries();
  return result;
}

export async function updateEntryAction(_prev: ActionResult | null, formData: FormData): Promise<ActionResult> {
  await requireUser();
  const parsed = updateEntrySchema.safeParse(entryFormValues(formData));
  if (!parsed.success) return failValidation(parsed.error, t("common.checkForm"));

  const result = await updateEntry(await createClient(), parsed.data);
  if (result.ok) refreshMyEntries();
  return result;
}

export async function deleteEntryAction(formId: number): Promise<ActionResult> {
  await requireUser();
  const id = formIdSchema.safeParse(formId);
  if (!id.success) return fail("validation", t("common.error"));

  const result = await deleteEntry(await createClient(), id.data);
  if (result.ok) refreshMyEntries();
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
  if (result.ok) refreshMyEntries();
  return result;
}

export async function removeAudioAction(formId: number): Promise<ActionResult> {
  await requireUser();
  const id = formIdSchema.safeParse(formId);
  if (!id.success) return fail("validation", t("common.error"));
  const result = await removeAudio(await createClient(), id.data);
  if (result.ok) refreshMyEntries();
  return result;
}
