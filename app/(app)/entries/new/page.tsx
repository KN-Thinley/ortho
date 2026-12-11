import type { Metadata } from "next";
import { Suspense } from "react";
import { Card } from "@/components/ui/Card";
import { listWritableDialects } from "@/lib/dal/dialects";
import { listMyEntries } from "@/lib/dal/entries";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/dal/session";
import { t } from "@/messages";
import { EntryTable } from "./EntryTable";

export const metadata: Metadata = { title: t("entries.newTitle") };

export default function NewEntryPage() {
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <header>
        <h1 className="text-title">{t("entries.newTitle")}</h1>
        <p className="mt-1 text-[0.9375rem] text-label-2">{t("entries.newSubtitle")}</p>
      </header>
      <Suspense fallback={<FormSkeleton />}>
        <NewEntryContent />
      </Suspense>
    </div>
  );
}

async function NewEntryContent() {
  const user = await requireUser();
  const dialects = await listWritableDialects(user);
  if (!dialects.length) {
    return (
      <Card>
        <p className="text-[0.9375rem] text-label-2">{t("entries.noDialects")}</p>
      </Card>
    );
  }
  const entries = await listMyEntries(await createClient(), user.id);
  return <EntryTable userId={user.id} dialects={dialects} entries={entries} />;
}

function FormSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-4">
      <span className="sr-only">{t("common.loading")}</span>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-[4.5rem] animate-pulse rounded-control bg-fill motion-reduce:animate-none" />
      ))}
    </div>
  );
}
