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

const DZ_HEAD_STANDARD = "\u0F62\u0FAB\u0F7C\u0F44\u0F0B\u0F41"; // rdzong kha with subjoined DZA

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

  it("accepts the standard spelling of the Dzongkha heading too", () => {
    const { rows } = readDocxTable(docx(table([[TSJ_HEAD, DZ_HEAD_STANDARD, "English"], [KA, KHA, "x"]])));
    expect(rows).toEqual([{ dz: KHA.trim(), form: KA, en: "x", note: "" }]);
  });

  it("a table without headings continues the previous table's columns", () => {
    const { rows } = readDocxTable(
      docx(table([["No.", "Dzongkha", "Tshangla", "English"], ["1", KA, KHA, "a"]]) + table([["2", KHA, KA, "b"]])),
    );
    expect(rows[1]).toEqual({ dz: KHA.trim(), form: KA, en: "b", note: "" });
  });

  it("without headings, a numbered first column is skipped", () => {
    const { rows } = readDocxTable(docx(table([["1", KA, KHA, "a"], ["2.", KHA, KA, ""]])));
    expect(rows.map((r) => [r.dz, r.en])).toEqual([
      [KA, "a"],
      [KHA.trim(), ""],
    ]);
  });

  it("handles merged cells, content controls and text boxes", () => {
    const span = `<w:tc><w:tcPr><w:gridSpan w:val="2"/></w:tcPr><w:p><w:r><w:t>${KA}</w:t></w:r></w:p></w:tc>`;
    const plain = (t: string) => `<w:tc><w:p><w:r><w:t>${t}</w:t></w:r></w:p></w:tc>`;
    const boxed = `<w:tc><w:p><w:r><w:t>note</w:t></w:r><w:r><mc:AlternateContent xmlns:mc="m"><mc:Choice><w:txbxContent><w:p><w:r><w:t>BOX</w:t></w:r></w:p></w:txbxContent></mc:Choice><mc:Fallback><w:t>BOX</w:t></mc:Fallback></mc:AlternateContent></w:r></w:p></w:tc>`;
    const head = `<w:tr>${["Dzongkha", "(merged)", "Tshangla", "English", "Note"].map(plain).join("")}</w:tr>`;
    const body = `<w:sdt><w:sdtContent><w:tr>${span}${plain(KHA)}${plain("en")}${boxed}</w:tr></w:sdtContent></w:sdt>`;
    const { rows } = readDocxTable(docx(`<w:tbl>${head}${body}</w:tbl>`));
    expect(rows).toEqual([{ dz: KA, form: KHA.trim(), en: "en", note: "note" }]);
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
