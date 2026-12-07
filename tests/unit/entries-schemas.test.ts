import { describe, expect, it } from "vitest";
import { entryRowSchema, updateEntrySchema, validateEntryRows } from "@/lib/entries/schemas";

const KA = "\u0F40\u0F0B\u0F41";
const GA = "\u0F42\u0F0B\u0F44";
const SHAD = "\u0F0D";

describe("entryRowSchema", () => {
  it("accepts a full row, trimming and dropping blanks", () => {
    expect(entryRowSchema.parse({ dz: ` ${KA}${SHAD} `, form: GA, en: " water ", note: " Noun " })).toEqual({
      dz: `${KA}${SHAD}`,
      form: GA,
      en: "water",
      note: "Noun",
    });
  });

  it("English and Note are optional", () => {
    expect(entryRowSchema.parse({ dz: KA, form: GA, en: "", note: "" })).toEqual({ dz: KA, form: GA });
  });

  it("needs Dzongkha script in both word columns", () => {
    const r = entryRowSchema.safeParse({ dz: "water", form: "", en: "water" });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues.map((i) => i.path[0]).sort()).toEqual(["dz", "form"]);
  });

  it("limits English and Note to 200 characters", () => {
    expect(entryRowSchema.safeParse({ dz: KA, form: GA, en: "x".repeat(201) }).success).toBe(false);
    expect(entryRowSchema.safeParse({ dz: KA, form: GA, note: "x".repeat(201) }).success).toBe(false);
  });
});

describe("validateEntryRows", () => {
  it("keeps each row's position and gives one message per field", () => {
    const { valid, invalid } = validateEntryRows([{ dz: KA, form: GA }, { dz: KA, form: "" }, null, { dz: KA, form: GA, en: "x" }]);
    expect(valid.map((v) => v.index)).toEqual([0, 3]);
    expect(invalid.get(1)).toEqual({ form: ["Required."] });
    expect(invalid.get(2)).toEqual({ _row: [expect.any(String)] });
  });
});

describe("updateEntrySchema", () => {
  it("needs a form id and a Dzongkha form; region and note are optional", () => {
    expect(updateEntrySchema.parse({ formId: "7", form: GA, region: "", note: " adj " })).toEqual({ formId: 7, form: GA, note: "adj" });
    expect(updateEntrySchema.safeParse({ formId: "x", form: GA }).success).toBe(false);
    expect(updateEntrySchema.safeParse({ formId: "7", form: GA, region: "x".repeat(81) }).success).toBe(false);
  });
});
