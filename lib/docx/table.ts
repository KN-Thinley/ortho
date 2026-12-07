/**
 * Reads word rows from the tables in a Word (.docx) document, in the browser.
 * The expected layout is the one contributors already use:
 *
 *   Dzongkha | Tshangla | English | Note        (an optional "No." column too)
 *
 * The first row may be headings (English or Dzongkha); when it is, columns
 * are matched by heading, so their order doesn't matter. Without headings
 * the columns are read in the order above. Blank rows are skipped. Nothing
 * is validated here: the rows go into the entry table for checking.
 */
import { unzipSync } from "fflate";
import { normalizeDz } from "@/lib/dz/normalize";
import { MAX_IMPORT_ROWS } from "./limits";

export { MAX_IMPORT_ROWS };

export type ImportedRow = { dz: string; form: string; en: string; note: string };
type Column = keyof ImportedRow | "skip";

export class DocxImportError extends Error {
  constructor(readonly code: "unreadable" | "noTable" | "empty") {
    super(code);
  }
}

const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const STANDARD_ORDER: Column[] = ["dz", "form", "en", "note"];

// Dzongkha headings, as code points: rdzong kha, tshangs la.
const DZ_HEADING = String.fromCodePoint(0x0f62, 0x0f97, 0x0f7c, 0x0f44, 0x0f0b, 0x0f41);
const TSJ_HEADING = String.fromCodePoint(0x0f5a, 0x0f44, 0x0f66, 0x0f0b, 0x0f63);

function headingColumn(text: string): Column | null {
  const dz = normalizeDz(text);
  if (dz.includes(DZ_HEADING) || /dzongkha/i.test(text)) return "dz";
  if (dz.includes(TSJ_HEADING) || /tshangla|sharchop/i.test(text)) return "form";
  if (/english|meaning/i.test(text)) return "en";
  if (/note|remark|part of speech/i.test(text)) return "note";
  if (/^\s*(no\.?|#|sl\.?\s*no\.?|s\.?\s*no\.?)\s*$/i.test(text)) return "skip";
  return null;
}

const children = (el: Element, name: string) =>
  Array.from(el.childNodes).filter((n): n is Element => n.nodeType === 1 && (n as Element).localName === name);

/** Text of one cell: runs joined, paragraphs, tabs and breaks as spaces, whitespace collapsed. */
function cellText(tc: Element): string {
  const paragraphs = Array.from(tc.getElementsByTagNameNS(W_NS, "p")).map((p) => {
    let s = "";
    for (const node of Array.from(p.getElementsByTagNameNS(W_NS, "*"))) {
      if (node.localName === "t") s += node.textContent ?? "";
      else if (node.localName === "tab" || node.localName === "br") s += " ";
    }
    return s;
  });
  return paragraphs.join(" ").replace(/\s+/g, " ").trim();
}

function tableRows(tbl: Element, out: ImportedRow[]): boolean {
  const rows = children(tbl, "tr").map((tr) => children(tr, "tc").map(cellText));
  if (!rows.length) return false;

  let columns = STANDARD_ORDER;
  const headings = rows[0].map(headingColumn);
  if (headings.filter((c) => c && c !== "skip").length >= 2) {
    columns = headings.map((c) => c ?? "skip");
    rows.shift();
  }

  for (const cells of rows) {
    const row: ImportedRow = { dz: "", form: "", en: "", note: "" };
    cells.forEach((text, i) => {
      const col = columns[i];
      if (col && col !== "skip" && !row[col]) row[col] = text;
    });
    if (!row.dz && !row.form && !row.en && !row.note) continue;
    if (out.length === MAX_IMPORT_ROWS) return true;
    out.push(row);
  }
  return false;
}

function insideTable(el: Element): boolean {
  for (let p = el.parentElement; p; p = p.parentElement) if (p.localName === "tbl") return true;
  return false;
}

export function readDocxTable(file: ArrayBuffer): { rows: ImportedRow[]; truncated: boolean } {
  let xml: string;
  try {
    const files = unzipSync(new Uint8Array(file), { filter: (f) => f.name === "word/document.xml" });
    const doc = files["word/document.xml"];
    if (!doc) throw new Error("no document.xml");
    xml = new TextDecoder().decode(doc);
  } catch {
    throw new DocxImportError("unreadable");
  }

  const dom = new DOMParser().parseFromString(xml, "application/xml");
  if (dom.getElementsByTagName("parsererror").length) throw new DocxImportError("unreadable");
  // Top-level tables only: a table nested in a cell is part of that cell.
  const tables = Array.from(dom.getElementsByTagNameNS(W_NS, "tbl")).filter((t) => !insideTable(t));
  if (!tables.length) throw new DocxImportError("noTable");

  const rows: ImportedRow[] = [];
  let truncated = false;
  for (const tbl of tables) {
    if (tableRows(tbl, rows)) {
      truncated = true;
      break;
    }
  }
  if (!rows.length) throw new DocxImportError("empty");
  return { rows, truncated };
}
