import { normalizeDz } from "@/lib/dz/normalize";

/** The typed values of one row of the entry table. */
type Values = { dz: string; form: string; en: string; note: string };

export const isBlankRow = (r: Values) => !r.dz.trim() && !r.form.trim() && !r.en.trim() && !r.note.trim();

/** For each row, the index of another row with the same Tshangla spelling, or null. */
export function repeatedRows(rows: Pick<Values, "form">[]): (number | null)[] {
  const byForm = new Map<string, number[]>();
  rows.forEach((r, i) => {
    const key = normalizeDz(r.form);
    if (key) byForm.set(key, [...(byForm.get(key) ?? []), i]);
  });
  return rows.map((r, i) => (byForm.get(normalizeDz(r.form)) ?? []).find((j) => j !== i) ?? null);
}
