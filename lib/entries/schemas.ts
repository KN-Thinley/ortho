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
  .min(1, t("entries.errors.required"))
  .max(200, t("entries.errors.dzTooLong"))
  .refine(isTibetanText, t("entries.errors.dzScript"));

const id = z.coerce.number().int().positive();
const region = z.preprocess(blank, z.string().trim().max(80, t("entries.errors.regionTooLong")).optional());

export const entrySchema = z
  .object({
    dialectId: id.max(32767),
    lexemeId: z.preprocess(blank, id.optional()),
    dz: z.preprocess(blank, dzText.optional()),
    en: z.preprocess(blank, z.string().trim().max(200, t("entries.errors.enTooLong")).optional()),
    partOfSpeech: z.preprocess(blank, z.enum(PARTS_OF_SPEECH).optional()),
    form: dzText,
    region,
    confirmDuplicate: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
  })
  .superRefine((v, ctx) => {
    if (v.lexemeId) return;
    if (!v.dz) ctx.addIssue({ code: "custom", path: ["dz"], message: t("entries.errors.required") });
    if (!v.en) ctx.addIssue({ code: "custom", path: ["en"], message: t("entries.errors.meaningRequired") });
  });
export type EntryInput = z.infer<typeof entrySchema>;

export const updateEntrySchema = z.object({ formId: id, form: dzText, region });
export type UpdateEntryInput = z.infer<typeof updateEntrySchema>;

export const formIdSchema = id;

export function entryFormValues(formData: FormData) {
  const get = (k: string) => formData.get(k) ?? undefined;
  return {
    formId: get("formId"),
    dialectId: get("dialectId"),
    lexemeId: get("lexemeId"),
    dz: get("dz"),
    en: get("en"),
    partOfSpeech: get("partOfSpeech"),
    form: get("form"),
    region: get("region"),
    confirmDuplicate: get("confirmDuplicate"),
  };
}
