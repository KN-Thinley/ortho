import { describe, expect, it } from "vitest";
import { isBlankRow, mergeImported, newRow, repeatedRows } from "@/lib/entries/table";

const KA = String.fromCodePoint(0x0f40);
const SHAD = String.fromCodePoint(0x0f0d);

describe("entry table rows", () => {
  it("new rows are blank and have unique keys", () => {
    const a = newRow();
    const b = newRow({ dz: KA });
    expect(isBlankRow(a)).toBe(true);
    expect(isBlankRow(b)).toBe(false);
    expect(isBlankRow(newRow({ note: "  " }))).toBe(true);
    expect(a.key).not.toBe(b.key);
  });

  it("finds Tshangla spellings repeated within the table, ignoring a closing shad", () => {
    const rows = [newRow({ form: KA }), newRow({ form: "x" }), newRow({ form: `${KA}${SHAD} ` }), newRow({ form: "" }), newRow({ form: "" })];
    expect(repeatedRows(rows)).toEqual([2, null, 0, null, null]);
  });

  it("imports into the blank rows and keeps rows already typed", () => {
    const typed = newRow({ dz: KA });
    const merged = mergeImported([typed, newRow()], [{ dz: "a", form: "b", en: "c", note: "d" }], 10);
    expect(merged?.map((r) => r.dz)).toEqual([KA, "a"]);
    expect(merged?.[0]).toBe(typed);
  });

  it("refuses an import that would go over the limit", () => {
    expect(mergeImported([newRow({ dz: KA })], [{ dz: "a", form: "", en: "", note: "" }], 1)).toBeNull();
  });
});
