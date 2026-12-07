/**
 * Allowed characters in Dzongkha/dialect fields: the Tibetan block
 * (U+0F00–U+0FFF), ordinary spaces and zero-width space (U+200B, used as an
 * invisible line-break hint). Kept identical to the `dz_text` SQL domain.
 */
export const DZ_ALLOWED_PATTERN = "^[\\u0F00-\\u0FFF\\u200B ]+$";

const allowed = new RegExp(DZ_ALLOWED_PATTERN, "u");
// A value needs at least one base letter: om (U+0F00), consonants (U+0F40–U+0F6C)
// or the head marks U+0F88–U+0F8C. Vowel signs and subjoined letters alone are not enough.
const hasLetter = /[\u0F00\u0F40-\u0F6C\u0F88-\u0F8C]/u;

export function isTibetanText(value: string): boolean {
  return allowed.test(value) && hasLetter.test(value);
}
