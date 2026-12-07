"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import type { ActionResult } from "@/lib/action-result";
import { MIN_PASSWORD } from "@/lib/auth/password-rules";
import { t } from "@/messages";
import { changePassword } from "./actions";

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(changePassword, null, "/change-password");
  const error = state && !state.ok ? state.error : null;

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {error && !error.fieldErrors && <Notice tone="error">{error.message}</Notice>}
      <Field
        label={t("auth.newPassword")}
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={MIN_PASSWORD}
        required
        autoFocus
        hint={t("auth.passwordHint", { min: MIN_PASSWORD })}
        errors={error?.fieldErrors?.password}
      />
      <Field
        label={t("auth.confirmPassword")}
        name="confirm"
        type="password"
        autoComplete="new-password"
        required
        errors={error?.fieldErrors?.confirm}
      />
      <Button type="submit" size="lg" pending={pending} className="mt-2 w-full">
        {t("auth.savePassword")}
      </Button>
    </form>
  );
}
