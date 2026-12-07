import { describe, expect, it } from "vitest";
import { lexemeSchema, mergeSchema, reviewSchema } from "@/lib/review/schemas";

describe("review schemas", () => {
  it("rejecting needs a reason; approving doesn't", () => {
    expect(reviewSchema.safeParse({ formId: "1", decision: "rejected", note: "  " }).success).toBe(false);
    expect(reviewSchema.parse({ formId: "1", decision: "rejected", note: " fix " })).toEqual({ formId: 1, decision: "rejected", note: "fix" });
    expect(reviewSchema.parse({ formId: "1", decision: "approved", note: "" })).toEqual({ formId: 1, decision: "approved" });
    expect(reviewSchema.safeParse({ formId: "1", decision: "pending" }).success).toBe(false);
  });

  it("lexeme edits need Dzongkha script and an English meaning", () => {
    const ka = String.fromCodePoint(0x0f40);
    expect(lexemeSchema.parse({ lexemeId: "3", dz: ka, en: " water ", partOfSpeech: "" })).toEqual({ lexemeId: 3, dz: ka, en: "water" });
    expect(lexemeSchema.safeParse({ lexemeId: "3", dz: "water", en: "water" }).success).toBe(false);
  });

  it("merge needs two different words", () => {
    expect(mergeSchema.safeParse({ sourceId: 1, targetId: 1 }).success).toBe(false);
    expect(mergeSchema.parse({ sourceId: "1", targetId: "2" })).toEqual({ sourceId: 1, targetId: 2 });
  });
});
