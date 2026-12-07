import { t } from "@/messages";

export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center px-4 py-10 sm:py-16">
      <p className="mb-6 text-headline text-label-2">{t("app.name")}</p>
      <div className="w-full max-w-sm">{children}</div>
    </main>
  );
}
