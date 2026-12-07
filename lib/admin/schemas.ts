import { z } from "zod";
import { t } from "@/messages";

const displayName = z
  .string()
  .trim()
  .min(1, t("admin.users.errors.nameRequired"))
  .max(80, t("admin.users.errors.nameTooLong"));

const role = z.enum(["admin", "contributor"], { error: t("admin.users.errors.roleInvalid") });

const dialectIds = z
  // smallint in Postgres.
  .array(z.coerce.number().int().positive().max(32767, t("admin.users.errors.dialectUnknown")))
  .default([])
  .transform((ids) => [...new Set(ids)]);

export const createUserSchema = z.object({
  displayName,
  email: z.string().trim().toLowerCase().pipe(z.email(t("auth.errors.emailInvalid"))),
  role,
  dialectIds,
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z.object({
  userId: z.uuid(),
  displayName,
  role,
  dialectIds,
});
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const userIdSchema = z.uuid();

/** Reads a user form, including repeated `dialectIds` checkboxes. */
export function userFormValues(formData: FormData) {
  return { ...Object.fromEntries(formData), dialectIds: formData.getAll("dialectIds") };
}
