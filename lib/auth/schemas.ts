import { z } from "zod";
import { t } from "@/messages";

import { MAX_PASSWORD_BYTES, MIN_PASSWORD } from "./password-rules";

export const passwordSchema = z
  .string()
  .min(MIN_PASSWORD, t("auth.errors.passwordShort", { min: MIN_PASSWORD }))
  .refine((v) => new TextEncoder().encode(v).length <= MAX_PASSWORD_BYTES, t("auth.errors.passwordLong"));

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email(t("auth.errors.emailInvalid"))),
  password: z.string().min(1, t("auth.errors.passwordRequired")),
});

export const changePasswordSchema = z
  .object({ password: passwordSchema, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: t("auth.errors.mismatch") });

const DEFAULT_NEXT = "/dashboard";
const AUTH_PAGES = new Set(["/login", "/change-password"]);

/** Only same-origin relative paths; anything else falls back to the dashboard. */
export function safeNextPath(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return DEFAULT_NEXT;
  const path = next.split(/[?#]/)[0];
  return AUTH_PAGES.has(path) ? DEFAULT_NEXT : next;
}
