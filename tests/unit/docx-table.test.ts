// @vitest-environment jsdom
import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { DocxImportError, MAX_IMPORT_ROWS, readDocxTable } from "@/lib/docx/table";

const DZ_HEAD = "\u0F62\u0F97\u0F7C\u0F44\u0F0B\u0F41\u0F0D    "; // "Dzongkha" in Dzongkha, as in the sample
const TSJ_HEAD = "\u0F5A\u0F44\u0F66\u0F0B\u0F63\u0F0D"; // "Tshangla" in Dzongkha
const KA = "\u0F40\u0F0D";
const KHA = "\u0F41\u0F0B\u0F42\u0F0D ";

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
/** A cell; "|" splits it into separate runs, "\n" into paragraphs. */
const cell = (text: string) =>
  `<w:tc>${text
    .split("\n")
    .map((p) => `<w:p>${p.split("|").map((r) => `<w:r><w:t xml:space="preserve">${esc(r)}</w:t></w:r>`).join("")}</w:p>`)
    .join("")}</w:tc>`;
const table = (rows: string[][]) => `<w:tbl>${rows.map((r) => `<w:tr>${r.map(cell).join("")}</w:tr>`).join("")}</w:tbl>`;
const docx = (body: string) =>
  zipSync({
    "[Content_Types].xml": strToU8("<Types/>"),
    "word/document.xml": strToU8(`<?xml version="1.0"?><w:document ${W}><w:body>${body}</w:body></w:document>`),
  }).buffer as ArrayBuffer;

describe("readDocxTable", () => {
  it("reads the sample layout: Dzongkha headings, blank cells, trailing spaces", () => {
    const result = readDocxTable(
      docx(
        `<w:p><w:r><w:t>Title</w:t></w:r></w:p>` +
          table([
            [DZ_HEAD, TSJ_HEAD, "English", "Note"],
            [KA, KHA, "Greeting ", "Noun"],
            [KHA, KA, "", "conj."],
            ["", "", "", ""],
            [KA, "", "", ""],
          ]),
      ),
    );
    expect(result).toEqual({
      rows: [
        { dz: KA, form: KHA.trim(), en: "Greeting", note: "Noun" },
        { dz: KHA.trim(), form: KA, en: "", note: "conj." },
        { dz: KA, form: "", en: "", note: "" },
      ],
      truncated: false,
    });
  });

  it("joins runs and paragraphs inside a cell", () => {
    const { rows } = readDocxTable(docx(table([["Dzongkha", "Tshangla", "English", "Note"], [KA, KA, "Good|bye", "a\nb"]])));
    expect(rows[0]).toMatchObject({ en: "Goodbye", note: "a b" });
  });

  it("follows the headings when columns are in another order, and skips a No. column", () => {
    const { rows } = readDocxTable(docx(table([["No.", "English", "Tshangla", "Dzongkha"], ["7", "water", KA, KHA]])));
    expect(rows).toEqual([{ dz: KHA.trim(), form: KA, en: "water", note: "" }]);
  });

  it("without headings, reads columns in the standard order", () => {
    const { rows } = readDocxTable(docx(table([[KA, KHA, "water", "n."]])));
    expect(rows).toEqual([{ dz: KA, form: KHA.trim(), en: "water", note: "n." }]);
  });

  it("treats a table nested in a cell as part of that cell", () => {
    const nested = `<w:tbl><w:tr><w:tc><w:p><w:r><w:t>${KA}</w:t></w:r></w:p>${table([["inner", "x"]])}</w:tc><w:tc><w:p><w:r><w:t>${KHA}</w:t></w:r></w:p></w:tc></w:tr></w:tbl>`;
    const { rows } = readDocxTable(docx(nested));
    expect(rows).toHaveLength(1);
    expect(rows[0].form).toBe(KHA.trim());
  });

  it("reads every table in the document", () => {
    const { rows } = readDocxTable(docx(table([["Dzongkha", "Tshangla"], [KA, KA]]) + table([[KHA, KHA]])));
    expect(rows.map((r) => r.dz)).toEqual([KA, KHA.trim()]);
  });

  it(`stops at ${MAX_IMPORT_ROWS} rows`, () => {
    const many = Array.from({ length: MAX_IMPORT_ROWS + 3 }, () => [KA, KA]);
    const result = readDocxTable(docx(table(many)));
    expect(result.rows).toHaveLength(MAX_IMPORT_ROWS);
    expect(result.truncated).toBe(true);
  });

  it("explains what's wrong with unusable files", () => {
    const code = (buf: ArrayBuffer) => {
      try {
        readDocxTable(buf);
      } catch (e) {
        return e instanceof DocxImportError ? e.code : "other";
      }
    };
    expect(code(strToU8("not a zip").buffer as ArrayBuffer)).toBe("unreadable");
    expect(code(docx("<w:p><w:r><w:t>no table</w:t></w:r></w:p>"))).toBe("noTable");
    expect(code(docx(table([["Dzongkha", "Tshangla"], ["", ""]])))).toBe("empty");
  });
});
