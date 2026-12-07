import type { Metadata } from "next";
import { Suspense } from "react";
import { signAudioUrls } from "@/lib/dal/audio";
import { listPendingForms, REVIEW_LIMIT } from "@/lib/dal/review";
import { requireAdmin } from "@/lib/dal/session";
import { createClient } from "@/lib/supabase/server";
import { t } from "@/messages";
import { ReviewQueue } from "./ReviewQueue";

export const metadata: Metadata = { title: t("review.title") };

export default function ReviewPage() {
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <header>
        <h1 className="text-title">{t("review.title")}</h1>
        <p className="mt-1 text-[0.9375rem] text-label-2">{t("review.subtitle")}</p>
      </header>
      <Suspense fallback={<QueueSkeleton />}>
        <ReviewContent />
      </Suspense>
    </div>
  );
}

async function ReviewContent() {
  await requireAdmin();
  const db = await createClient();
  const items = await listPendingForms(db);
  const urls = await signAudioUrls(db, items.flatMap((i) => (i.audioPath ? [i.audioPath] : [])));
  return (
    <ReviewQueue
      items={items.map((i) => ({ ...i, audioUrl: i.audioPath ? (urls.get(i.audioPath) ?? null) : null }))}
      truncated={items.length === REVIEW_LIMIT}
    />
  );
}

function QueueSkeleton() {
  return (
    <div role="status" className="flex flex-col gap-3">
      <span className="sr-only">{t("common.loading")}</span>
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-36 animate-pulse rounded-card bg-fill motion-reduce:animate-none" />
      ))}
    </div>
  );
}
