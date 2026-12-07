/**
 * Allowed characters in Dzongkha/dialect fields: the Tibetan block
 * (U+0F00–U+0FFF), ordinary spaces and zero-width space (U+200B, used as an
 * invisible line-break hint). Kept identical to the `dz_text` SQL domain.
 */
export const DZ_ALLOWED_PATTERN = "^[\\u0F00-\\u0FFF\\u200B ]+$";

const allowed = new RegExp(DZ_ALLOWED_PATTERN, "u");
// Tibetan letters, vowel signs and subjoined letters; a value needs at least one.
const hasLetter = /[ཀ-ྼ]/u;

export function isTibetanText(value: string): boolean {
  return allowed.test(value) && hasLetter.test(value);
}
