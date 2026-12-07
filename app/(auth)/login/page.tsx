import type { Metadata } from "next";
import { Suspense } from "react";
import { Card } from "@/components/ui/Card";
import { t } from "@/messages";
import { LoginForm, type LoginReason } from "./LoginForm";

export const metadata: Metadata = { title: t("auth.signIn") };

async function LoginFormFromParams({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const params = await searchParams;
  const next = typeof params.next === "string" ? params.next : undefined;
  const reason =
    params.reason === "inactive" || params.reason === "password-changed" ? (params.reason as LoginReason) : undefined;
  return <LoginForm next={next} reason={reason} />;
}

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <>
      <Card>
        <h1 className="text-title">{t("auth.signIn")}</h1>
        <p className="mt-1.5 mb-6 text-[0.9375rem] text-label-2">{t("auth.signInSubtitle")}</p>
        <Suspense fallback={<LoginForm />}>
          <LoginFormFromParams searchParams={searchParams} />
        </Suspense>
      </Card>
      <p className="mt-5 px-2 text-center text-footnote text-label-3">{t("auth.noSignup")}</p>
    </>
  );
}
