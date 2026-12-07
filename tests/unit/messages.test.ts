import { describe, expect, it } from "vitest";
import { t } from "@/messages";

describe("t()", () => {
  it("returns a message by dotted key", () => {
    expect(t("auth.signIn")).toBe("Sign in");
  });

  it("interpolates {placeholders}", () => {
    expect(t("stats.wordsCount", { count: 3 })).toBe("3 words");
  });

  it("leaves unknown placeholders visible rather than dropping them", () => {
    expect(t("stats.wordsCount", {})).toBe("{count} words");
  });

  it("ignores inherited properties when interpolating", () => {
    const vars = Object.create({ count: 99 }) as Record<string, number>;
    expect(t("stats.wordsCount", vars)).toBe("{count} words");
  });
});
