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

// Dzongkha headings, as code points: rdzong kha (standard subjoined DZA, and
// the common subjoined JA spelling), tshangs la.
const DZ_HEADINGS = [
  String.fromCodePoint(0x0f62, 0x0fab, 0x0f7c, 0x0f44, 0x0f0b, 0x0f41),
  String.fromCodePoint(0x0f62, 0x0f97, 0x0f7c, 0x0f44, 0x0f0b, 0x0f41),
];
const TSJ_HEADING = String.fromCodePoint(0x0f5a, 0x0f44, 0x0f66, 0x0f0b, 0x0f63);
const ROW_NUMBER = /^\s*\d+\s*[.)]?\s*$/;

function headingColumn(text: string): Column | null {
  const dz = normalizeDz(text);
  if (DZ_HEADINGS.some((h) => dz.includes(h)) || /dzongkha/i.test(text)) return "dz";
  if (dz.includes(TSJ_HEADING) || /tshangla|sharchop/i.test(text)) return "form";
  if (/english|meaning/i.test(text)) return "en";
  if (/note|remark|part of speech/i.test(text)) return "note";
  if (/^\s*(no\.?|#|sl\.?\s*no\.?|s\.?\s*no\.?)\s*$/i.test(text)) return "skip";
  return null;
}

// Wrappers that can sit between a table and its rows, or a row and its cells.
const TRANSPARENT = new Set(["sdt", "sdtContent", "customXml", "smartTag"]);

/** Child elements named `name`, looking through content controls and similar wrappers. */
function items(el: Element, name: string): Element[] {
  const out: Element[] = [];
  for (const child of Array.from(el.children)) {
    if (child.localName === name) out.push(child);
    else if (TRANSPARENT.has(child.localName)) out.push(...items(child, name));
  }
  return out;
}

/**
 * Text of one cell: runs joined; paragraphs, tabs and breaks as spaces;
 * whitespace collapsed. Text boxes and compatibility fallbacks are skipped:
 * they are drawings, and Word stores their text twice.
 */
function cellText(tc: Element): string {
  let text = "";
  const walk = (el: Element) => {
    for (const child of Array.from(el.children)) {
      const name = child.localName;
      if (name === "txbxContent" || name === "Fallback" || name === "tcPr") continue;
      if (name === "t") text += child.textContent ?? "";
      else if (name === "tab" || name === "br") text += " ";
      else {
        walk(child);
        if (name === "p") text += " ";
      }
    }
  };
  walk(tc);
  return text.replace(/\s+/g, " ").trim();
}

/** A row's cell texts by grid column, so merged cells keep later columns in place. */
function rowCells(tr: Element): string[] {
  const cells: string[] = [];
  for (const tc of items(tr, "tc")) {
    const props = Array.from(tc.children).find((c) => c.localName === "tcPr");
    const span = Number(props?.getElementsByTagNameNS(W_NS, "gridSpan")[0]?.getAttributeNS(W_NS, "val") ?? 1);
    cells.push(cellText(tc));
    for (let i = 1; i < Math.min(Math.max(span, 1), 20); i++) cells.push("");
  }
  return cells;
}

/**
 * Appends one table's rows. Returns the columns used, so a following table
 * without headings (Word splits long tables) continues with them.
 */
function tableRows(tbl: Element, previous: Column[] | null, out: ImportedRow[]): { columns: Column[]; full: boolean } {
  const rows = items(tbl, "tr").map(rowCells);
  let columns = previous ?? STANDARD_ORDER;
  if (rows.length) {
    const headings = rows[0].map(headingColumn);
    if (headings.filter((c) => c && c !== "skip").length >= 2) {
      columns = headings.map((c) => c ?? "skip");
      rows.shift();
    } else if (!previous) {
      // No headings anywhere yet: a first column of row numbers is skipped.
      const firsts = rows.map((r) => r[0] ?? "").filter(Boolean);
      if (firsts.length && firsts.every((v) => ROW_NUMBER.test(v))) columns = ["skip", ...STANDARD_ORDER];
    }
  }

  for (const cells of rows) {
    const row: ImportedRow = { dz: "", form: "", en: "", note: "" };
    cells.forEach((text, i) => {
      const col = columns[i];
      if (col && col !== "skip" && !row[col]) row[col] = text;
    });
    if (!row.dz && !row.form && !row.en && !row.note) continue;
    if (out.length === MAX_IMPORT_ROWS) return { columns, full: true };
    out.push(row);
  }
  return { columns, full: false };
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
  let columns: Column[] | null = null;
  for (const tbl of tables) {
    const result = tableRows(tbl, columns, rows);
    columns = result.columns;
    if (result.full) {
      truncated = true;
      break;
    }
  }
  if (!rows.length) throw new DocxImportError("empty");
  return { rows, truncated };
}
