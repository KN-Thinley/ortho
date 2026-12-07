import type { Metadata } from "next";
import { Card } from "@/components/ui/Card";
import { t } from "@/messages";
import { ChangePasswordForm } from "./ChangePasswordForm";

export const metadata: Metadata = { title: t("auth.changeTitle") };

export default function ChangePasswordPage() {
  return (
    <Card>
      <h1 className="text-title">{t("auth.changeTitle")}</h1>
      <p className="mt-1.5 mb-6 text-[0.9375rem] text-label-2">{t("auth.changeSubtitle")}</p>
      <ChangePasswordForm />
    </Card>
  );
}
