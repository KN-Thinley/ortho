import { z } from "zod";
import { dzText, PARTS_OF_SPEECH } from "@/lib/entries/schemas";
import { t } from "@/messages";

const id = z.coerce.number().int().positive();
const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const reviewSchema = z
  .object({
    formId: id,
    decision: z.enum(["approved", "rejected"]),
    note: z.preprocess(blank, z.string().trim().max(500, t("review.errors.reasonTooLong")).optional()),
  })
  .superRefine((v, ctx) => {
    if (v.decision === "rejected" && !v.note) {
      ctx.addIssue({ code: "custom", path: ["note"], message: t("review.errors.reasonRequired") });
    }
  });
export type ReviewInput = z.infer<typeof reviewSchema>;

export const lexemeSchema = z.object({
  lexemeId: id,
  dz: dzText,
  en: z.string().trim().min(1, t("entries.errors.required")).max(200, t("entries.errors.enTooLong")),
  partOfSpeech: z.preprocess(blank, z.enum(PARTS_OF_SPEECH).optional()),
});
export type LexemeInput = z.infer<typeof lexemeSchema>;

export const mergeSchema = z
  .object({ sourceId: id, targetId: id })
  .refine((v) => v.sourceId !== v.targetId, { message: t("lexemes.errors.sameWord"), path: ["targetId"] });
