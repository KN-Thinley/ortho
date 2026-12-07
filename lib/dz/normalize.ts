/**
 * Search/duplicate normalization. Must match `normalize_dz` / `normalize_en`
 * in the SQL migrations exactly; both are covered by tests.
 */

const NON_BREAKING_TSHEG = /༌/g;
const ZERO_WIDTH_SPACE = /​/g;
const WHITESPACE_RUN = /\s+/g;
// Trailing tsheg, shad variants (U+0F0D–U+0F12), gter tsheg (U+0F14) and spaces.
const TRAILING_PUNCT = /[་།-༒༔\s]+$/u;

export function normalizeDz(value: string): string {
  return value
    .normalize("NFC")
    .replace(NON_BREAKING_TSHEG, "་")
    .replace(ZERO_WIDTH_SPACE, "")
    .replace(WHITESPACE_RUN, " ")
    .trim()
    .replace(TRAILING_PUNCT, "");
}

export function normalizeEn(value: string): string {
  return value.normalize("NFC").replace(WHITESPACE_RUN, " ").trim().toLowerCase();
}
