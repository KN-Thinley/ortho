import { describe, expect, it } from "vitest";
import { isTibetanText } from "@/lib/dz/validate";
import { dzTerms, enTerms, normalizeDz, normalizeEn } from "@/lib/dz/normalize";

const KA = "ཀ"; // ཀ
const TSHEG = "་"; // ་
const SHAD = "།"; // །

describe("isTibetanText", () => {
  it.each([
    ["ཁ་ཁ", true],
    ["རྫོང་ཁ་", true],
    ["བཀྲ་ཤིས་ བདེ་ལེགས།", true], // space + shad allowed
    [`${KA}\u200B${KA}`, true], // zero-width space allowed
    ["dzongkha", false],
    ["ཁ་ a", false],
    ["ཁ1", true], // digits allowed
    ["ཁ་ཁ?", true], // ASCII punctuation and symbols allowed
    ["(ཁ་ཁ) / ཀ-ཁ, \"ཀ\" 'ཁ' [ཀ] {ཁ} ཀ! ཁ; ཀ: ཁ.", true],
    ["\u201CཁཀA\u201D", false], // Latin letter still rejected
    ["\u201Cཁ་ཁ\u201D \u2018ཀ\u2019 ཀ\u2013ཁ ཀ\u2014ཁ ཀ\u2026", true], // curly quotes, dashes, ellipsis
    ["Zཀ", false],
    ["? ( )", false], // symbols only: no letter
    ["ཀ\u00E9", false], // accented Latin rejected
    ["", false],
    ["   ", false],
    ["།", false], // punctuation only: no letter
    ["་ ། ", false],
    ["\u0F72", false], // lone vowel sign: no base letter
    ["\u0F71", false],
    ["\u0F90", false], // lone subjoined letter
    ["ཀ\u0F72", true],
    ["ༀ", true], // om syllable
  ])("%j → %s", (input, expected) => {
    expect(isTibetanText(input)).toBe(expected);
  });
});

describe("normalizeDz", () => {
  it("strips trailing tsheg and shad", () => {
    expect(normalizeDz(`ཁ་ཁ${TSHEG}`)).toBe("ཁ་ཁ");
    expect(normalizeDz(`ཁ་ཁ${SHAD}`)).toBe("ཁ་ཁ");
    expect(normalizeDz(`ཁ་ཁ${TSHEG}${SHAD} `)).toBe("ཁ་ཁ");
    expect(normalizeDz("ཁ་ཁ༎")).toBe("ཁ་ཁ");
  });

  it("keeps internal tsheg", () => {
    expect(normalizeDz("རྫོང་ཁ")).toBe("རྫོང་ཁ");
  });

  it("maps non-breaking tsheg (U+0F0C) to tsheg", () => {
    expect(normalizeDz("ཁ\u0F0Cཁ")).toBe("ཁ་ཁ");
  });

  it("collapses whitespace, removes zero-width space, trims", () => {
    expect(normalizeDz("  ཁ་   ཁ\u200B ")).toBe("ཁ་ ཁ");
  });

  it("is NFC: decomposed and precomposed vowel sequences compare equal", () => {
    // U+0F73 (ཱི) is composition-excluded; NFC yields U+0F71 U+0F72.
    expect(normalizeDz("ཀཱི")).toBe(normalizeDz("ཀཱི"));
    // Canonical reordering of combining marks.
    expect(normalizeDz("ཀཱི")).toBe(normalizeDz("ཀཱི"));
  });

  it("removes a ZWSP between spaces the same as plain spaces", () => {
    expect(normalizeDz("ཁ \u200B ཁ")).toBe("ཁ ཁ");
  });

  it("returns NFC even when removing a ZWSP brings marks together out of order", () => {
    expect(normalizeDz("ཀ\u0F72\u200B\u0F71")).toBe(normalizeDz("ཀ\u0F71\u0F72"));
  });

  it("is idempotent", () => {
    const once = normalizeDz(" རྫོང་ཁ་། ");
    expect(normalizeDz(once)).toBe(once);
  });
});

describe("normalizeEn", () => {
  it("lowercases, trims and collapses whitespace", () => {
    expect(normalizeEn("  Hello   World ")).toBe("hello world");
  });
  it("applies NFC", () => {
    expect(normalizeEn("Café")).toBe("café");
  });
});

describe("terms", () => {
  const KHA = String.fromCodePoint(0x0f41);
  const GA = String.fromCodePoint(0x0f42);
  const NYIS_SHAD = String.fromCodePoint(0x0f0e);

  it("splits a Dzongkha cell into normalized words on , ; / | and shad marks", () => {
    expect(dzTerms(`${KA}${TSHEG}${KHA}${SHAD} ${GA}${TSHEG}`)).toEqual([`${KA}${TSHEG}${KHA}`, GA]);
    expect(dzTerms(`${KA}, ${KHA} / ${GA}${NYIS_SHAD}${KA}`)).toEqual([KA, KHA, GA]);
    expect(dzTerms(`${KA}${SHAD}`)).toEqual([KA]);
    expect(dzTerms(" , ")).toEqual([]);
  });

  it("splits an English cell into normalized words and phrases", () => {
    expect(enTerms("Water, liquid;  RIVER water / water")).toEqual(["water", "liquid", "river water"]);
    expect(enTerms("")).toEqual([]);
  });
});
