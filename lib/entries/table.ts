import { dzTerms, enTerms, normalizeDz, normalizeEn } from "@/lib/dz/normalize";

/** The typed values of one row of the entry table. */
type Values = { dz: string; form: string; en: string; note: string };

export const isBlankRow = (r: Values) => !r.dz.trim() && !r.form.trim() && !r.en.trim() && !r.note.trim();

/**
 * For each row, the index of another row sharing a word of its Tshangla
 * spelling (or Dzongkha / English, with col "dz" / "en"), or null. A cell may
 * hold several words; any one in common counts.
 */
export function repeatedRows<C extends "form" | "dz" | "en" = "form">(rows: Pick<Values, C>[], col: C = "form" as C): (number | null)[] {
  const termsOf = col === "en" ? enTerms : dzTerms;
  const byTerm = new Map<string, number[]>();
  const rowTerms = rows.map((r) => termsOf(r[col]));
  rowTerms.forEach((terms, i) => terms.forEach((term) => byTerm.set(term, [...(byTerm.get(term) ?? []), i])));
  return rowTerms.map((terms, i) => {
    for (const term of terms) {
      const other = byTerm.get(term)!.find((j) => j !== i);
      if (other !== undefined) return other;
    }
    return null;
  });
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
