"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { AudioInput, type Clip } from "@/components/audio/AudioInput";
import { DzPalette } from "@/components/dz/DzPalette";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { FilterChips } from "@/components/ui/FilterChips";
import { Sheet } from "@/components/ui/Sheet";
import { WordGloss } from "@/components/entries/WordGloss";
import { uploadClip } from "@/lib/audio/upload";
import { cx } from "@/lib/cx";
import type { MyEntry } from "@/lib/dal/entries";
import { wordName } from "@/lib/entries/word";
import { formatDate } from "@/lib/format";
import { t } from "@/messages";
import { deleteEntryAction, removeAudioAction, updateEntryAction } from "./actions";

export type MyEntryView = MyEntry & { audioUrl: string | null };
type Filter = "all" | MyEntry["status"];
type SheetState = { kind: "none" } | { kind: "edit" | "delete"; entry: MyEntryView };

const editable = (e: MyEntry) => e.status !== "approved";

export function MyEntries({ entries }: { entries: MyEntryView[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [sheet, setSheet] = useState<SheetState>({ kind: "none" });
  const close = () => setSheet({ kind: "none" });

  if (!entries.length) {
    return (
      <div className="flex flex-col items-center gap-4 rounded-card bg-surface p-8 text-center shadow-card">
        <p className="text-[0.9375rem] text-label-2">{t("entries.empty")}</p>
        <Link
          href="/entries/new"
          className="flex min-h-11 items-center rounded-control bg-accent px-5 font-semibold text-on-accent transition-transform duration-150 active:scale-[0.97]"
        >
          {t("entries.addFirst")}
        </Link>
      </div>
    );
  }

  const count = (s: Filter) => (s === "all" ? entries.length : entries.filter((e) => e.status === s).length);
  const visible = filter === "all" ? entries : entries.filter((e) => e.status === filter);
  const option = (value: Filter, label: string) => ({ value, label, count: count(value) });

  return (
    <div className="flex flex-col gap-4">
      <FilterChips
        label={t("entries.filterLabel")}
        value={filter}
        onChange={setFilter}
        options={[
          option("all", t("entries.filterAll")),
          option("pending", t("entries.status_pending")),
          option("rejected", t("entries.status_rejected")),
          option("approved", t("entries.status_approved")),
        ]}
      />
      <p className="sr-only" aria-live="polite">
        {t("entries.resultsCount", { count: visible.length })}
      </p>

      {visible.length === 0 ? (
        <p className="rounded-card bg-surface p-8 text-center text-[0.9375rem] text-label-2">{t("entries.emptyFilter")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {visible.map((entry) => (
            <EntryCard
              key={entry.id}
              entry={entry}
              onEdit={() => setSheet({ kind: "edit", entry })}
              onDelete={() => setSheet({ kind: "delete", entry })}
            />
          ))}
        </ul>
      )}

      <Sheet open={sheet.kind === "edit"} onClose={close} title={t("entries.editTitle")}>
        {sheet.kind === "edit" && <EditEntryForm entry={sheet.entry} onDone={close} />}
      </Sheet>
      <Sheet
        open={sheet.kind === "delete"}
        onClose={close}
        title={t("entries.deleteTitle")}
        description={t("entries.deleteBody")}
      >
        {sheet.kind === "delete" && <DeleteButton entry={sheet.entry} onDone={close} />}
      </Sheet>
    </div>
  );
}

const STATUS_TONE: Record<MyEntry["status"], string> = {
  pending: "bg-fill text-label-2",
  approved: "bg-success-soft text-success",
  rejected: "bg-danger-soft text-danger",
};

function EntryCard({ entry, onEdit, onDelete }: { entry: MyEntryView; onEdit: () => void; onDelete: () => void }) {
  return (
    <li className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-card sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-footnote font-semibold text-label-3 tabular-nums">{t("entries.entryNo", { no: entry.entryNo })}</p>
          <p className="text-[1.375rem] leading-tight" lang="dz">
            {entry.form}
          </p>
          <p className="mt-1 text-[0.9375rem]">
            <WordGloss dz={entry.dz} en={entry.en} />
            {entry.partOfSpeech && <span className="text-label-3"> · {t(`entries.pos_${entry.partOfSpeech}`)}</span>}
          </p>
          {entry.note && (
            <p className="mt-1 text-[0.9375rem] text-label-2">
              <span className="text-label-3">{t("entries.note")}: </span>
              {entry.note}
            </p>
          )}
        </div>
        <span className={cx("shrink-0 rounded-full px-2.5 py-1 text-[0.75rem] font-medium", STATUS_TONE[entry.status])}>
          {t(`entries.status_${entry.status}`)}
        </span>
      </div>

      <p className="text-footnote text-label-3">
        {entry.dialectName}
        {entry.region && ` · ${entry.region}`} · {t("entries.added", { date: formatDate(entry.createdAt) })}
      </p>

      {entry.status === "rejected" && entry.reviewNote && (
        <div className="rounded-control bg-danger-soft px-3.5 py-2.5">
          <p className="text-footnote font-medium text-danger">{t("entries.reviewNote")}</p>
          <p className="text-[0.9375rem]">{entry.reviewNote}</p>
        </div>
      )}

      {entry.audioUrl && <audio controls preload="none" src={entry.audioUrl} className="h-10 w-full" aria-label={t("audio.play")} />}

      {editable(entry) && (
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onEdit} aria-label={`${t("entries.edit")}: ${wordName(entry)}`}>
            {t("entries.edit")}
          </Button>
          <Button variant="plain" onClick={onDelete} aria-label={`${t("entries.delete")}: ${wordName(entry)}`} className="text-danger">
            {t("entries.delete")}
          </Button>
        </div>
      )}
    </li>
  );
}

function EditEntryForm({ entry, onDone }: { entry: MyEntryView; onDone: () => void }) {
  const [state, formAction, pending] = useActionState(updateEntryAction, null);
  const [form, setForm] = useState(entry.form);
  const [region, setRegion] = useState(entry.region ?? "");
  const [note, setNote] = useState(entry.note ?? "");
  const [clip, setClip] = useState<Clip | null>(null);
  const [dropCurrent, setDropCurrent] = useState(false);
  const [audioError, setAudioError] = useState(false);
  const errors = state && !state.ok ? state.error.fieldErrors : undefined;
  const saved = state?.ok === true && !audioError;
  const busy = pending || saved;

  // After the text is saved, apply the audio change, then close. If that
  // fails, stay open with an error; submitting again retries.
  const handled = useRef<unknown>(null);
  useEffect(() => {
    if (!saved || handled.current === state) return;
    handled.current = state;
    void (async () => {
      let audioOk = true;
      if (clip) audioOk = await uploadClip(entry.id, clip);
      else if (dropCurrent && entry.audioPath) audioOk = (await removeAudioAction(entry.id)).ok;
      if (audioOk) onDone();
      else setAudioError(true);
    })();
  }, [saved, state, clip, dropCurrent, entry.id, entry.audioPath, onDone]);

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setAudioError(false);
    const data = new FormData(e.currentTarget);
    startTransition(() => formAction(data));
  }

  const showCurrent = entry.audioUrl && !dropCurrent && !clip;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      {state && !state.ok && !state.error.fieldErrors && <Notice tone="error">{state.error.message}</Notice>}
      {audioError && <Notice tone="error">{t("audio.errors.editFailed")}</Notice>}
      <input type="hidden" name="formId" value={entry.id} />
      <p className="text-[0.9375rem]">
        <span className="text-label-3 tabular-nums">{t("entries.entryNo", { no: entry.entryNo })} · </span>
        <WordGloss dz={entry.dz} en={entry.en} />
      </p>
      <Field
        label={t("entries.form", { dialect: entry.dialectName })}
        name="form"
        lang="dz"
        value={form}
        onChange={(e) => setForm(e.target.value)}
        autoComplete="off"
        spellCheck={false}
        errors={errors?.form}
      />
      <DzPalette />
      <Field
        label={t("entries.region")}
        hint={t("entries.regionHint")}
        name="region"
        value={region}
        onChange={(e) => setRegion(e.target.value)}
        autoComplete="off"
        errors={errors?.region}
      />
      <Field
        label={t("entries.note")}
        hint={t("entries.noteHint")}
        name="note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={200}
        autoComplete="off"
        errors={errors?.note}
      />
      {showCurrent ? (
        <div className="flex flex-col gap-2">
          <span className="text-footnote font-medium text-label-2">{t("entries.currentAudio")}</span>
          <div className="flex items-center gap-2 rounded-control bg-fill p-1.5 pl-3">
            <audio controls preload="none" src={entry.audioUrl!} className="h-10 min-w-0 flex-1" aria-label={t("audio.play")} />
            <Button type="button" variant="plain" onClick={() => setDropCurrent(true)} aria-label={t("audio.remove")}>
              <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V4h6v3" />
              </svg>
            </Button>
          </div>
        </div>
      ) : (
        <AudioInput value={clip} onChange={setClip} disabled={busy} />
      )}
      <Button type="submit" size="lg" pending={busy} className="mt-1">
        {entry.status === "rejected" ? t("entries.editSubmit") : t("entries.editSubmitPending")}
      </Button>
    </form>
  );
}

function DeleteButton({ entry, onDone }: { entry: MyEntryView; onDone: () => void }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-3">
      {error && <Notice tone="error">{error}</Notice>}
      <Button
        variant="destructive"
        size="lg"
        pending={pending}
        onClick={() =>
          start(async () => {
            const result = await deleteEntryAction(entry.id);
            if (result.ok) onDone();
            else setError(result.error.message);
          })
        }
      >
        {t("entries.delete")}
      </Button>
    </div>
  );
}
