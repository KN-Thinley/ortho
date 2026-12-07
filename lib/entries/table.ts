import { normalizeDz } from "@/lib/dz/normalize";

/** One editable row of the entry table, as typed. */
export type DraftRow = {
  key: string;
  dz: string;
  form: string;
  en: string;
  note: string;
  /** From the last save attempt, by column ("_row" for the whole row). */
  errors?: Record<string, string[]>;
};

type Values = Pick<DraftRow, "dz" | "form" | "en" | "note">;

let seq = 0;
/**
 * A row. Rows rendered on the server must be given a key (it ends up in
 * element ids, which must match when the page hydrates); rows added later in
 * the browser can use the counter.
 */
export function newRow(values: Partial<Values> = {}, key = `row-${++seq}`): DraftRow {
  return { key, dz: "", form: "", en: "", note: "", ...values };
}

export const isBlankRow = (r: Values) => !r.dz.trim() && !r.form.trim() && !r.en.trim() && !r.note.trim();

/** For each row, the index of another row with the same Tshangla spelling, or null. */
export function repeatedRows(rows: Pick<DraftRow, "form">[]): (number | null)[] {
  const first = new Map<string, number[]>();
  rows.forEach((r, i) => {
    const key = normalizeDz(r.form);
    if (key) first.set(key, [...(first.get(key) ?? []), i]);
  });
  return rows.map((r, i) => {
    const same = first.get(normalizeDz(r.form)) ?? [];
    return same.find((j) => j !== i) ?? null;
  });
}

/** Imported rows replace the blank ones; null if the result would exceed max. */
export function mergeImported(rows: DraftRow[], imported: Values[], max: number): DraftRow[] | null {
  const kept = rows.filter((r) => !isBlankRow(r));
  if (kept.length + imported.length > max) return null;
  return [...kept, ...imported.map((v) => newRow(v))];
}
