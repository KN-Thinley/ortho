import { describe, expect, it } from "vitest";
import { isBlankRow, matchesEntrySearch, repeatedRows } from "@/lib/entries/table";

const KA = String.fromCodePoint(0x0f40);
const SHAD = String.fromCodePoint(0x0f0d);
const row = (v: Partial<{ dz: string; form: string; en: string; note: string }>) => ({ dz: "", form: "", en: "", note: "", ...v });

describe("entry table rows", () => {
  it("a row is blank when every cell is empty or spaces", () => {
    expect(isBlankRow(row({}))).toBe(true);
    expect(isBlankRow(row({ note: "  " }))).toBe(true);
    expect(isBlankRow(row({ dz: KA }))).toBe(false);
  });

  it("finds Tshangla spellings repeated within the table, ignoring a closing shad", () => {
    const rows = [row({ form: KA }), row({ form: "x" }), row({ form: `${KA}${SHAD} ` }), row({}), row({})];
    expect(repeatedRows(rows)).toEqual([2, null, 0, null, null]);
  });

  it("finds Dzongkha words repeated within the table", () => {
    const rows = [row({ dz: KA, form: "a" }), row({ dz: `${KA}${SHAD}`, form: "b" }), row({ form: KA })];
    expect(repeatedRows(rows, "dz")).toEqual([1, 0, null]);
  });

  it("finds English repeated within the table, ignoring case and spacing", () => {
    const rows = [row({ en: "Water" }), row({ en: " water  " }), row({ en: "milk" }), row({})];
    expect(repeatedRows(rows, "en")).toEqual([1, 0, null, null]);
  });

  it("counts a row as repeated when any one of its words is in another row", () => {
    const KHA = String.fromCodePoint(0x0f41);
    expect(repeatedRows([row({ en: "water, liquid" }), row({ en: "Liquid" }), row({ en: "fire" })], "en")).toEqual([1, 0, null]);
    expect(repeatedRows([row({ dz: `${KA}${SHAD} ${KHA}` }), row({ dz: KHA }), row({ dz: KA })], "dz")).toEqual([2, 0, 0]);
  });
});


describe("entry table search", () => {
  const word = row({ dz: "རྫོང་ཁ", form: "ཀ་ཁ", en: "Language" });

  it("matches Dzongkha and dialect substrings with normalized pasted text", () => {
    for (const query of ["རྫོང", " རྫོང\u0F0C\u200Bཁ། ", "རྫོང་ཁ".normalize("NFD"), "ཀ་ཁ་"]) {
      expect(matchesEntrySearch(word, query)).toBe(true);
    }
    expect(matchesEntrySearch(word, "མི")).toBe(false);
  });

  it("matches English without case sensitivity and treats empty input as no filter", () => {
    expect(matchesEntrySearch(word, " LANG ")).toBe(true);
    expect(matchesEntrySearch(word, "water")).toBe(false);
    expect(matchesEntrySearch(word, "  ")).toBe(true);
    expect(matchesEntrySearch(word, "།")).toBe(false);
  });
});
