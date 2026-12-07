import type { Metadata } from "next";
import { Suspense } from "react";
import { LEXEME_LIMIT, searchLexemes } from "@/lib/dal/review";
import { requireAdmin } from "@/lib/dal/session";
import { createClient } from "@/lib/supabase/server";
import { t } from "@/messages";
import { LexemeManager } from "./LexemeManager";

export const metadata: Metadata = { title: t("lexemes.title") };

export default function LexemesPage({ searchParams }: PageProps<"/admin/lexemes">) {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <header>
        <h1 className="text-title">{t("lexemes.title")}</h1>
        <p className="mt-1 text-[0.9375rem] text-label-2">{t("lexemes.subtitle")}</p>
      </header>
      <Suspense fallback={<ListSkeleton />}>
        <LexemesContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function LexemesContent({ searchParams }: Pick<PageProps<"/admin/lexemes">, "searchParams">) {
  await requireAdmin();
  const { q } = await searchParams;
  const query = typeof q === "string" ? q.slice(0, 200) : "";
  const rows = await searchLexemes(await createClient(), query);
  return <LexemeManager rows={rows} query={query} truncated={rows.length === LEXEME_LIMIT} />;
}

function ListSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-3">
      <span className="sr-only">{t("common.loading")}</span>
      <div className="h-11 animate-pulse rounded-control bg-fill motion-reduce:animate-none" />
      <div className="h-72 animate-pulse rounded-card bg-fill motion-reduce:animate-none" />
    </div>
  );
}
