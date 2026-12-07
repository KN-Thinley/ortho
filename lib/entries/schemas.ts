import { z } from "zod";
import { isTibetanText } from "@/lib/dz/validate";
import type { Database } from "@/lib/supabase/database.types";
import { t } from "@/messages";

export type PartOfSpeech = Database["public"]["Enums"]["part_of_speech"];
export const PARTS_OF_SPEECH = [
  "noun",
  "verb",
  "adjective",
  "adverb",
  "pronoun",
  "particle",
  "numeral",
  "other",
] as const satisfies readonly PartOfSpeech[];

/** Empty form fields arrive as "" — treat them as absent. */
const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const dzText = z
  .string({ error: t("entries.errors.required") })
  .trim()
  // abort: an empty field gets "Required", not also "Use Dzongkha script".
  .min(1, { error: t("entries.errors.required"), abort: true })
  .max(200, t("entries.errors.dzTooLong"))
  .refine(isTibetanText, t("entries.errors.dzScript"));

const id = z.coerce.number().int().positive();
const optionalText = (max: number, message: string) =>
  z.preprocess(blank, z.string().trim().max(max, message).optional());
const region = optionalText(80, t("entries.errors.regionTooLong"));
const note = optionalText(200, t("entries.errors.noteTooLong"));

export const dialectIdSchema = id.max(32767);
export const MAX_ROWS = 500;

/** One row of the entry table: Dzongkha | Tshangla | English | Note. */
export const entryRowSchema = z.object({
  dz: dzText,
  form: dzText,
  en: optionalText(200, t("entries.errors.enTooLong")),
  note,
});
export type EntryRow = z.infer<typeof entryRowSchema>;

/** Validates rows one by one, so one bad row doesn't hold up the others. */
export function validateEntryRows(rows: unknown[]) {
  const valid: { index: number; row: EntryRow }[] = [];
  const invalid = new Map<number, Record<string, string[]>>();
  rows.forEach((raw, index) => {
    const parsed = entryRowSchema.safeParse(raw);
    if (parsed.success) return valid.push({ index, row: parsed.data });
    const fieldErrors: Record<string, string[]> = {};
    for (const issue of parsed.error.issues) (fieldErrors[String(issue.path[0] ?? "_row")] ??= []).push(issue.message);
    invalid.set(index, fieldErrors);
  });
  return { valid, invalid };
}

export const updateEntrySchema = z.object({ formId: id, form: dzText, region, note });
export type UpdateEntryInput = z.infer<typeof updateEntrySchema>;

export const formIdSchema = id;

export function entryFormValues(formData: FormData) {
  const get = (k: string) => formData.get(k) ?? undefined;
  return { formId: get("formId"), form: get("form"), region: get("region"), note: get("note") };
}
