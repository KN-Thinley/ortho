/**
 * On-screen Dzongkha keyboard layout. Code points are numeric so no Tibetan
 * literal (or look-alike) ever ends up in source. Names are Wylie-style, used
 * as accessible labels.
 */
export type DzKey = { char: string; name: string; combining?: boolean };

const key = (cp: number, name: string, combining = false): DzKey => ({
  char: String.fromCodePoint(cp),
  name,
  combining,
});

const CONSONANTS: [number, string][] = [
  [0x0f40, "ka"], [0x0f41, "kha"], [0x0f42, "ga"], [0x0f44, "nga"],
  [0x0f45, "ca"], [0x0f46, "cha"], [0x0f47, "ja"], [0x0f49, "nya"],
  [0x0f4f, "ta"], [0x0f50, "tha"], [0x0f51, "da"], [0x0f53, "na"],
  [0x0f54, "pa"], [0x0f55, "pha"], [0x0f56, "ba"], [0x0f58, "ma"],
  [0x0f59, "tsa"], [0x0f5a, "tsha"], [0x0f5b, "dza"], [0x0f5d, "wa"],
  [0x0f5e, "zha"], [0x0f5f, "za"], [0x0f60, "'a"], [0x0f61, "ya"],
  [0x0f62, "ra"], [0x0f63, "la"], [0x0f64, "sha"], [0x0f66, "sa"],
  [0x0f67, "ha"], [0x0f68, "a"],
];

const VOWELS: [number, string][] = [
  [0x0f72, "vowel i"], [0x0f74, "vowel u"], [0x0f7a, "vowel e"], [0x0f7c, "vowel o"],
];

const SUBJOINED: [number, string][] = [
  [0x0fb1, "subjoined ya"], [0x0fb2, "subjoined ra"], [0x0fb3, "subjoined la"], [0x0fad, "subjoined wa"],
  [0x0f90, "subjoined ka"], [0x0f92, "subjoined ga"], [0x0f94, "subjoined nga"], [0x0f97, "subjoined ja"],
  [0x0f99, "subjoined nya"], [0x0f9f, "subjoined ta"], [0x0fa1, "subjoined da"], [0x0fa3, "subjoined na"],
  [0x0fa4, "subjoined pa"], [0x0fa6, "subjoined ba"], [0x0fa8, "subjoined ma"], [0x0fa9, "subjoined tsa"],
  [0x0fab, "subjoined dza"], [0x0fb7, "subjoined ha"],
];

const DIGITS: [number, string][] = Array.from({ length: 10 }, (_, i) => [0x0f20 + i, `digit ${i}`]);

export const KEY_SETS = {
  letters: CONSONANTS.map(([cp, n]) => key(cp, n)),
  vowels: [...VOWELS, ...SUBJOINED].map(([cp, n]) => key(cp, n, true)),
  numbers: DIGITS.map(([cp, n]) => key(cp, n)),
} as const;
export type KeySet = keyof typeof KEY_SETS;

export const TSHEG = key(0x0f0b, "tsheg");
export const SHAD = key(0x0f0d, "shad");
/** Dotted circle: shows a combining mark on its own. */
export const DOTTED_CIRCLE = String.fromCodePoint(0x25cc);

/** Text before `pos` minus its last code point (surrogate-safe). */
export function dropLastCodePoint(text: string): string {
  const chars = Array.from(text);
  chars.pop();
  return chars.join("");
}
