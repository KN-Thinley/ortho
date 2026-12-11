import { normalizeDz, normalizeEn } from "@/lib/dz/normalize";

/** The typed values of one row of the entry table. */
type Values = { dz: string; form: string; en: string; note: string };

export const isBlankRow = (r: Values) => !r.dz.trim() && !r.form.trim() && !r.en.trim() && !r.note.trim();

/**
 * For each row, the index of another row with the same Tshangla spelling (or
 * Dzongkha / English, with col "dz" / "en"), or null.
 */
export function repeatedRows<C extends "form" | "dz" | "en" = "form">(rows: Pick<Values, C>[], col: C = "form" as C): (number | null)[] {
  const norm = col === "en" ? normalizeEn : normalizeDz;
  const byText = new Map<string, number[]>();
  rows.forEach((r, i) => {
    const key = norm(r[col]);
    if (key) byText.set(key, [...(byText.get(key) ?? []), i]);
  });
  return rows.map((r, i) => (byText.get(norm(r[col])) ?? []).find((j) => j !== i) ?? null);
}

/** Search the loaded words using the same normalization as stored spellings. */
export function matchesEntrySearch(row: Pick<Values, "dz" | "form" | "en">, query: string): boolean {
  const en = normalizeEn(query);
  if (!en) return true;
  const dz = normalizeDz(query);
  return Boolean(
    (dz && (normalizeDz(row.dz).includes(dz) || normalizeDz(row.form).includes(dz))) ||
    normalizeEn(row.en).includes(en),
  );
}
