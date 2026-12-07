import { describe, expect, it } from "vitest";
import { isTibetanText } from "@/lib/dz/validate";
import { normalizeDz, normalizeEn } from "@/lib/dz/normalize";

const KA = "ཀ"; // ཀ
const TSHEG = "་"; // ་
const SHAD = "།"; // །

describe("isTibetanText", () => {
  it.each([
    ["ཁ་ཁ", true],
    ["རྫོང་ཁ་", true],
    ["བཀྲ་ཤིས་ བདེ་ལེགས།", true], // space + shad allowed
    [`${KA}​${KA}`, true], // zero-width space allowed
    ["dzongkha", false],
    ["ཁ་ a", false],
    ["ཁ1", false],
    ["", false],
    ["   ", false],
    ["།", false], // punctuation only: no letter
    ["་ ། ", false],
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
    expect(normalizeDz("ཁ༌ཁ")).toBe("ཁ་ཁ");
  });

  it("collapses whitespace, removes zero-width space, trims", () => {
    expect(normalizeDz("  ཁ་   ཁ​ ")).toBe("ཁ་ ཁ");
  });

  it("is NFC: decomposed and precomposed vowel sequences compare equal", () => {
    // U+0F73 (ཱི) is composition-excluded; NFC yields U+0F71 U+0F72.
    expect(normalizeDz("ཀཱི")).toBe(normalizeDz("ཀཱི"));
    // Canonical reordering of combining marks.
    expect(normalizeDz("ཀཱི")).toBe(normalizeDz("ཀཱི"));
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
