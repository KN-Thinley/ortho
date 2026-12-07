"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import type { ActionResult } from "@/lib/action-result";
import { t } from "@/messages";
import { signIn } from "./actions";

export type LoginReason = "inactive" | "password-changed";

export function LoginForm({ next, reason }: { next?: string; reason?: LoginReason }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(signIn, null, "/login");
  const error = state && !state.ok ? state.error : null;
  // Controlled so React's post-action form reset keeps the email (the password clears).
  const [email, setEmail] = useState("");

  return (
    <form action={action} className="flex flex-col gap-4" noValidate>
      {reason === "inactive" && !error && <Notice tone="error">{t("auth.errors.inactive")}</Notice>}
      {reason === "password-changed" && !error && <Notice tone="success">{t("auth.passwordChanged")}</Notice>}
      {error && !error.fieldErrors && <Notice tone="error">{error.message}</Notice>}
      {next && <input type="hidden" name="next" value={next} />}
      <Field
        label={t("auth.email")}
        name="email"
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        autoComplete="username"
        inputMode="email"
        autoCapitalize="none"
        spellCheck={false}
        required
        autoFocus
        errors={error?.fieldErrors?.email}
      />
      <Field
        label={t("auth.password")}
        name="password"
        type="password"
        autoComplete="current-password"
        required
        errors={error?.fieldErrors?.password}
      />
      <Button type="submit" size="lg" pending={pending} className="mt-2 w-full">
        {t("auth.signIn")}
      </Button>
    </form>
  );
}
