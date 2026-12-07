import { describe, expect, it } from "vitest";
import { fail, ok } from "@/lib/action-result";

describe("ActionResult helpers", () => {
  it("wraps data in a success result", () => {
    expect(ok({ id: 1 })).toEqual({ ok: true, data: { id: 1 } });
  });

  it("builds a failure with optional field errors", () => {
    expect(fail("validation", "Bad input", { email: ["Required"] })).toEqual({
      ok: false,
      error: { code: "validation", message: "Bad input", fieldErrors: { email: ["Required"] } },
    });
  });

  it("omits fieldErrors when not given", () => {
    expect(fail("forbidden", "Nope")).toEqual({ ok: false, error: { code: "forbidden", message: "Nope" } });
  });
});
