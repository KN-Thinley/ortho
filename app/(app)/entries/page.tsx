import type { Metadata } from "next";
import { Suspense } from "react";
import { signAudioUrls } from "@/lib/dal/audio";
import { listMyEntries } from "@/lib/dal/entries";
import { requireUser } from "@/lib/dal/session";
import { createClient } from "@/lib/supabase/server";
import { t } from "@/messages";
import { MyEntries } from "./MyEntries";

export const metadata: Metadata = { title: t("entries.myTitle") };

export default function MyEntriesPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <header>
        <h1 className="text-title">{t("entries.myTitle")}</h1>
        <p className="mt-1 text-[0.9375rem] text-label-2">{t("entries.mySubtitle")}</p>
      </header>
      <Suspense fallback={<ListSkeleton />}>
        <MyEntriesContent />
      </Suspense>
    </div>
  );
}

async function MyEntriesContent() {
  const user = await requireUser();
  const db = await createClient();
  const entries = await listMyEntries(db, user.id);
  const urls = await signAudioUrls(db, entries.flatMap((e) => (e.audioPath ? [e.audioPath] : [])));
  return <MyEntries entries={entries.map((e) => ({ ...e, audioUrl: e.audioPath ? (urls.get(e.audioPath) ?? null) : null }))} />;
}

function ListSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-3">
      <span className="sr-only">{t("common.loading")}</span>
      <div className="h-9 animate-pulse rounded-[0.65rem] bg-fill motion-reduce:animate-none" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-28 animate-pulse rounded-card bg-fill motion-reduce:animate-none" />
      ))}
    </div>
  );
}
