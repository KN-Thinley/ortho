import { describe, expect, it } from "vitest";
import { formatDate } from "@/lib/format";

describe("formatDate", () => {
  it("uses Thimphu time (UTC+6), not the machine's zone", () => {
    expect(formatDate("2026-12-06T19:30:00Z")).toBe("7 Dec 2026");
    expect(formatDate("2026-12-06T17:59:00Z")).toBe("6 Dec 2026");
  });
});
