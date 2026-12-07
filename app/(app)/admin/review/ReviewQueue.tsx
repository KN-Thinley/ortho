"use client";

import { startTransition, useActionState, useEffect, useOptimistic, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { Sheet } from "@/components/ui/Sheet";
import { TextArea } from "@/components/ui/TextArea";
import { WordGloss } from "@/components/entries/WordGloss";
import type { ReviewItem } from "@/lib/dal/review";
import { wordName } from "@/lib/entries/word";
import { formatDate } from "@/lib/format";
import { t } from "@/messages";
import { approveAction, rejectAction } from "./actions";

type Item = ReviewItem & { audioUrl: string | null };

export function ReviewQueue({ items, truncated }: { items: Item[]; truncated: boolean }) {
  // Reviewed cards disappear at once; the refreshed list arrives with the action.
  const [visible, hide] = useOptimistic(items, (list, id: number) => list.filter((i) => i.id !== id));
  const [announcement, setAnnouncement] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<Item | null>(null);

  function approve(item: Item) {
    setError(null);
    startTransition(async () => {
      hide(item.id);
      const result = await approveAction(item.id);
      if (result.ok) setAnnouncement(t("review.approved", { form: item.form }));
      else setError(result.error.message);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
      {error && <Notice tone="error">{error}</Notice>}
      {visible.length === 0 ? (
        <p className="rounded-card bg-surface p-8 text-center text-[0.9375rem] text-label-2">{t("review.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {visible.map((item) => (
            <li key={item.id} className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-card sm:p-5">
              <div>
                <p className="text-footnote font-semibold text-label-3 tabular-nums">{t("entries.entryNo", { no: item.entryNo })}</p>
                <p className="text-[1.375rem] leading-tight" lang="dz">
                  {item.form}
                </p>
                <p className="mt-1 text-[0.9375rem] text-label-2">
                  <WordGloss dz={item.dz} en={item.en} />
                  {item.note && <span className="text-label-3"> · {item.note}</span>}
                  {item.partOfSpeech && <span className="text-label-3"> · {t(`entries.pos_${item.partOfSpeech}`)}</span>}
                </p>
                <p className="mt-1 text-footnote text-label-3">
                  {item.dialectName}
                  {item.region && ` · ${item.region}`} · {t("review.by", { name: item.contributor })} ·{" "}
                  {formatDate(item.createdAt)}
                </p>
              </div>
              {item.audioUrl && <audio controls preload="none" src={item.audioUrl} className="h-10 w-full" aria-label={t("audio.play")} />}
              <div className="flex gap-2">
                <Button onClick={() => approve(item)} aria-label={`${t("review.approve")}: ${wordName(item)}`} className="flex-1 sm:flex-none">
                  {t("review.approve")}
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => setRejecting(item)}
                  aria-label={`${t("review.reject")}: ${wordName(item)}`}
                  className="flex-1 sm:flex-none"
                >
                  {t("review.reject")}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {truncated && <p className="text-center text-footnote text-label-3">{t("review.showing", { count: items.length })}</p>}

      <Sheet
        open={rejecting !== null}
        onClose={() => setRejecting(null)}
        title={t("review.rejectTitle")}
        description={t("review.rejectBody")}
      >
        {rejecting && (
          <RejectForm
            item={rejecting}
            onDone={() => {
              setAnnouncement(t("review.rejected", { form: rejecting.form }));
              setRejecting(null);
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function RejectForm({ item, onDone }: { item: Item; onDone: () => void }) {
  const [state, formAction, pending] = useActionState(rejectAction, null);
  const [note, setNote] = useState("");
  const errors = state && !state.ok ? state.error.fieldErrors : undefined;

  const handled = useRef<unknown>(null);
  useEffect(() => {
    if (state?.ok && handled.current !== state) {
      handled.current = state;
      onDone();
    }
  }, [state, onDone]);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget);
    startTransition(() => formAction(data));
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {state && !state.ok && !state.error.fieldErrors && <Notice tone="error">{state.error.message}</Notice>}
      <input type="hidden" name="formId" value={item.id} />
      <p className="text-[0.9375rem]">
        <span lang="dz" className="text-[1.25rem]">
          {item.form}
        </span>{" "}
        <WordGloss dz={item.dz} en={item.en} className="text-label-2" />
      </p>
      <TextArea
        label={t("review.reason")}
        hint={t("review.reasonHint")}
        name="note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={500}
        autoFocus
        errors={errors?.note}
      />
      <Button type="submit" variant="destructive" size="lg" pending={pending || state?.ok === true}>
        {t("review.rejectSubmit")}
      </Button>
    </form>
  );
}
