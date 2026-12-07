export type ActionErrorCode =
  | "validation"
  | "forbidden"
  | "conflict"
  | "not_found"
  | "rate_limited"
  | "server";

export type ActionError = {
  code: ActionErrorCode;
  message: string;
  fieldErrors?: Record<string, string[]>;
};

export type ActionResult<T = void> = { ok: true; data: T } | { ok: false; error: ActionError };

export function ok<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}

export function fail<T = never>(
  code: ActionErrorCode,
  message: string,
  fieldErrors?: Record<string, string[]>,
): ActionResult<T> {
  return { ok: false, error: fieldErrors ? { code, message, fieldErrors } : { code, message } };
}

/** Field errors from a failed Zod parse, as a validation failure. */
export function failValidation<T = never>(
  error: { issues: { path: PropertyKey[]; message: string }[] },
  message: string,
): ActionResult<T> {
  const fieldErrors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join(".") || "_form";
    (fieldErrors[key] ??= []).push(issue.message);
  }
  return fail("validation", message, fieldErrors);
}
