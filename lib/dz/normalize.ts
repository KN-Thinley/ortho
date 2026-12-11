/**
 * Search/duplicate normalization. Must match `normalize_dz` / `normalize_en`
 * in the SQL migrations exactly (same steps, same order, same character
 * classes); both sides are covered by tests.
 *
 * Order: character replacements first, then NFC (so removals can't leave
 * marks out of canonical order), then whitespace, then trailing punctuation.
 */

const NON_BREAKING_TSHEG = /\u0F0C/g;
const ZERO_WIDTH_SPACE = /\u200B/g;
// Explicit whitespace class (= JS \s), spelled out so SQL can use the identical set.
export const WS_CLASS =
  "\\t\\n\\v\\f\\r \\u00A0\\u1680\\u2000-\\u200A\\u2028\\u2029\\u202F\\u205F\\u3000\\uFEFF";
const WHITESPACE_RUN = new RegExp(`[${WS_CLASS}]+`, "gu");
// Trailing tsheg, shad variants (U+0F0D–U+0F12), gter tsheg (U+0F14) and spaces.
const TRAILING_PUNCT = /[\u0F0B\u0F0D-\u0F12\u0F14 ]+$/u;

function collapseWhitespace(value: string): string {
  return value.replace(WHITESPACE_RUN, " ").trim();
}

export function normalizeDz(value: string): string {
  const replaced = value.replace(NON_BREAKING_TSHEG, "\u0F0B").replace(ZERO_WIDTH_SPACE, "");
  return collapseWhitespace(replaced.normalize("NFC")).replace(TRAILING_PUNCT, "");
}

export function normalizeEn(value: string): string {
  return collapseWhitespace(value.normalize("NFC")).toLowerCase();
}

/*
 * A cell may hold several words ("water, liquid", "ཆུ། ཆུ་ཚན"). Duplicate
 * checks compare each word on its own. Must match `dz_terms` / `en_terms` in
 * the SQL migrations: split on the separators, normalize each piece, drop
 * empty ones and repeats.
 */
const DZ_SEPARATORS = /[,;/|\u0F0D-\u0F12]/u;
const EN_SEPARATORS = /[,;/|]/u;

function terms(value: string, separators: RegExp, normalize: (v: string) => string): string[] {
  return [...new Set(value.split(separators).map(normalize).filter(Boolean))];
}

/** The separate Dzongkha / Tshangla words in a cell, normalized. */
export const dzTerms = (value: string) => terms(value, DZ_SEPARATORS, normalizeDz);

/** The separate English words or phrases in a cell, normalized. */
export const enTerms = (value: string) => terms(value, EN_SEPARATORS, normalizeEn);
