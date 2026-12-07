import { describe, expect, it } from "vitest";
import { fail, failValidation, ok } from "@/lib/action-result";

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

describe("failValidation", () => {
  it("groups issues by dotted path", () => {
    const result = failValidation(
      {
        issues: [
          { path: ["email"], message: "Bad email" },
          { path: ["email"], message: "Too long" },
          { path: [], message: "Form-level" },
        ],
      },
      "Check the form",
    );
    expect(result).toEqual({
      ok: false,
      error: {
        code: "validation",
        message: "Check the form",
        fieldErrors: { email: ["Bad email", "Too long"], _form: ["Form-level"] },
      },
    });
  });
});
