import { describe, expect, it } from "vitest";
import { entrySchema, updateEntrySchema } from "@/lib/entries/schemas";

const KA = "\u0F40\u0F0B\u0F41";
const GA = "\u0F42\u0F0B\u0F44";
const base = { dialectId: "1", form: GA, region: "", lexemeId: "", partOfSpeech: "", confirmDuplicate: null };

describe("entrySchema", () => {
  it("accepts a new lexeme with dz + en, trimming and dropping blanks", () => {
    const r = entrySchema.parse({ ...base, dz: ` ${KA} `, en: " water ", partOfSpeech: "noun" });
    expect(r).toEqual({ dialectId: 1, dz: KA, en: "water", partOfSpeech: "noun", form: GA, confirmDuplicate: false });
  });

  it("accepts an existing lexeme id without dz/en", () => {
    const r = entrySchema.parse({ ...base, lexemeId: "42" });
    expect(r.lexemeId).toBe(42);
    expect(r.dz).toBeUndefined();
  });

  it("requires dz and en when no lexeme is chosen", () => {
    const r = entrySchema.safeParse({ ...base, dz: "", en: "" });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues.map((i) => i.path[0]).sort()).toEqual(["dz", "en"]);
  });

  it("rejects non-Dzongkha text in dz and form", () => {
    const r = entrySchema.safeParse({ ...base, dz: "water", en: "water", form: "ga nga" });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues.map((i) => i.path[0]).sort()).toEqual(["dz", "form"]);
  });

  it("reads the confirm checkbox and region", () => {
    expect(entrySchema.parse({ ...base, lexemeId: "1", region: " Trashigang ", confirmDuplicate: "on" })).toMatchObject({
      region: "Trashigang",
      confirmDuplicate: true,
    });
  });

  it("rejects unknown parts of speech and long regions", () => {
    expect(entrySchema.safeParse({ ...base, lexemeId: "1", partOfSpeech: "verbish" }).success).toBe(false);
    expect(entrySchema.safeParse({ ...base, lexemeId: "1", region: "x".repeat(81) }).success).toBe(false);
  });
});

describe("updateEntrySchema", () => {
  it("needs a form id and a Dzongkha form", () => {
    expect(updateEntrySchema.parse({ formId: "7", form: GA, region: "" })).toEqual({ formId: 7, form: GA });
    expect(updateEntrySchema.safeParse({ formId: "x", form: GA }).success).toBe(false);
  });
});
