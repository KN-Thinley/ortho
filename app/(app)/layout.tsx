import Link from "next/link";
import { Suspense } from "react";
import { AccountArea } from "@/components/shell/AccountArea";
import { t } from "@/messages";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="material sticky top-0 z-20 border-b border-separator pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 sm:flex-nowrap sm:px-6">
          <Link href="/dashboard" className="shrink-0 text-headline">
            {t("app.name")}
          </Link>
          <Suspense fallback={<div className="min-h-11 flex-1" aria-hidden />}>
            <AccountArea />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-8">
        {children}
      </main>
    </div>
  );
}
