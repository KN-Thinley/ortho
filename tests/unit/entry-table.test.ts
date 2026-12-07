import { describe, expect, it } from "vitest";
import { isBlankRow, repeatedRows } from "@/lib/entries/table";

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
});
