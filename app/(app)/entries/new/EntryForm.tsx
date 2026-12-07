"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { AudioInput, type Clip } from "@/components/audio/AudioInput";
import { DzPalette } from "@/components/dz/DzPalette";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Select } from "@/components/ui/Select";
import { Sheet } from "@/components/ui/Sheet";
import type { ActionResult } from "@/lib/action-result";
import { uploadClip } from "@/lib/audio/upload";
import type { DialectDTO } from "@/lib/dal/dialects";
import type { Duplicate, LexemeSuggestion, SubmitResult } from "@/lib/dal/entries";
import { PARTS_OF_SPEECH, type PartOfSpeech } from "@/lib/entries/schemas";
import { t } from "@/messages";
import { createEntryAction, suggestLexemesAction } from "../actions";

const SUGGEST_DELAY_MS = 250;

const posLabel = (pos: PartOfSpeech) => t(`entries.pos_${pos}`);

/** Swaps to a confirmation once saved; "Add another" mounts a fresh form. */
export function EntryForm({ dialects }: { dialects: DialectDTO[] }) {
  const [round, setRound] = useState(0);
  const [saved, setSaved] = useState<{ audioFailed: boolean; dialectId: number } | null>(null);
  const [lastDialect, setLastDialect] = useState(dialects[0].id);

  if (saved) {
    return (
      <div className="flex flex-col gap-4">
        <Notice tone="success">{t("entries.saved")}</Notice>
        {saved.audioFailed && <Notice tone="error">{t("audio.errors.upload")}</Notice>}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            size="lg"
            className="sm:flex-1"
            autoFocus
            onClick={() => {
              setLastDialect(saved.dialectId);
              setSaved(null);
              setRound((r) => r + 1);
            }}
          >
            {t("entries.addAnother")}
          </Button>
          <Link
            href="/entries"
            className="flex min-h-[3.25rem] items-center justify-center rounded-control bg-fill px-5 text-[1.0625rem] font-semibold text-accent transition-transform duration-150 active:scale-[0.97] sm:flex-1"
          >
            {t("entries.viewMine")}
          </Link>
        </div>
      </div>
    );
  }
  return <EntryFormFields key={round} dialects={dialects} initialDialect={lastDialect} onSaved={setSaved} />;
}

function EntryFormFields({
  dialects,
  initialDialect,
  onSaved,
}: {
  dialects: DialectDTO[];
  initialDialect: number;
  onSaved: (s: { audioFailed: boolean; dialectId: number }) => void;
}) {
  const formId = useId();
  const [state, formAction, pending] = useActionState(createEntryAction, null, "/entries/new");

  // With JS, dispatch the action ourselves: a form `action` makes React reset
  // the form afterwards, which blanks even a controlled <select> and would
  // wipe the form when we only came back with a warning. `action` stays for
  // submitting without JS.
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return; // e.g. Enter pressed again while saving
    const submitter = (e.nativeEvent as SubmitEvent).submitter;
    const data = new FormData(e.currentTarget, submitter);
    startTransition(() => formAction(data));
  }

  const [dialectId, setDialectId] = useState(String(initialDialect));
  const [dz, setDz] = useState("");
  const [lexeme, setLexeme] = useState<LexemeSuggestion | null>(null);
  const [en, setEn] = useState("");
  const [pos, setPos] = useState("");
  const [form, setForm] = useState("");
  const [region, setRegion] = useState("");
  const [clip, setClip] = useState<Clip | null>(null);
  const [dismissed, setDismissed] = useState<unknown>(null);

  const dialect = dialects.find((d) => String(d.id) === dialectId) ?? dialects[0];
  const suggestions = useSuggestions(lexeme ? "" : dz);
  const errors = state && !state.ok ? state.error.fieldErrors : undefined;
  const created = state?.ok && state.data.status === "created" ? state.data.formId : null;
  const duplicates = state?.ok && state.data.status === "duplicates" && dismissed !== state ? state.data.duplicates : null;

  // Once saved, upload the clip (if any) and hand over to the confirmation.
  const handled = useRef<unknown>(null);
  useEffect(() => {
    if (created === null || handled.current === state) return;
    handled.current = state;
    void (async () => {
      const audioOk = clip ? await uploadClip(created, clip) : true;
      onSaved({ audioFailed: !audioOk, dialectId: dialect.id });
    })();
  }, [created, state, clip, dialect.id, onSaved]);
  const busy = pending || created !== null;

  return (
    <>
      <form id={formId} action={formAction} onSubmit={submit} noValidate className="flex flex-col gap-5">
        <FormError state={state} />

        {dialects.length > 1 ? (
          <SegmentedControl
            label={t("entries.dialect")}
            name="dialectId"
            value={dialectId}
            onChange={setDialectId}
            options={dialects.map((d) => ({ value: String(d.id), label: d.nameEn }))}
          />
        ) : (
          <input type="hidden" name="dialectId" value={dialectId} />
        )}

        {lexeme ? (
          <div className="flex items-center gap-3 rounded-control bg-accent-soft p-3 pl-4">
            <input type="hidden" name="lexemeId" value={lexeme.id} />
            <div className="min-w-0 flex-1">
              <p className="text-footnote text-label-2">{t("entries.chosen")}</p>
              <p className="truncate">
                <span lang="dz">{lexeme.dz}</span> <span className="text-label-2">· {lexeme.en}</span>
              </p>
            </div>
            <Button type="button" variant="plain" onClick={() => setLexeme(null)}>
              {t("entries.change")}
            </Button>
          </div>
        ) : (
          <>
            <Field
              label={t("entries.dz")}
              hint={t("entries.dzHint")}
              name="dz"
              lang="dz"
              value={dz}
              onChange={(e) => setDz(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              required
              errors={errors?.dz}
            />
            {suggestions.length > 0 && (
              <section aria-labelledby={`${formId}-sugg`} className="-mt-2 flex flex-col gap-2">
                <h2 id={`${formId}-sugg`} className="text-footnote font-medium text-label-2">
                  {t("entries.suggestions")}
                </h2>
                <ul className="flex flex-col divide-y divide-separator overflow-hidden rounded-control bg-surface shadow-card">
                  {suggestions.map((s) => (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => setLexeme(s)}
                        className="flex min-h-11 w-full items-center gap-3 px-4 py-2 text-left transition-colors duration-100 hover:bg-fill active:bg-fill-strong"
                      >
                        <span lang="dz">{s.dz}</span>
                        <span className="min-w-0 flex-1 truncate text-label-2">{s.en}</span>
                        {s.partOfSpeech && <span className="text-footnote text-label-3">{posLabel(s.partOfSpeech)}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="text-footnote text-label-3">{t("entries.suggestionsHint")}</p>
              </section>
            )}
            <div className="grid gap-5 sm:grid-cols-[1fr_12rem]">
              <Field
                label={t("entries.en")}
                name="en"
                value={en}
                onChange={(e) => setEn(e.target.value)}
                autoComplete="off"
                required
                errors={errors?.en}
              />
              <Select
                label={t("entries.pos")}
                name="partOfSpeech"
                value={pos}
                onChange={(e) => setPos(e.target.value)}
                options={[{ value: "", label: t("entries.posNone") }, ...PARTS_OF_SPEECH.map((p) => ({ value: p, label: posLabel(p) }))]}
                errors={errors?.partOfSpeech}
              />
            </div>
          </>
        )}

        <Field
          label={t("entries.form", { dialect: dialect.nameEn })}
          hint={t("entries.formHint")}
          name="form"
          lang="dz"
          value={form}
          onChange={(e) => setForm(e.target.value)}
          autoComplete="off"
          spellCheck={false}
          required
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

        <AudioInput value={clip} onChange={setClip} disabled={busy} />

        <Button type="submit" size="lg" pending={busy} className="mt-1">
          {t("entries.submit")}
        </Button>
      </form>

      <Sheet
        open={duplicates !== null}
        onClose={() => setDismissed(state)}
        title={t("entries.duplicates.title")}
        description={t("entries.duplicates.body", { dialect: dialect.nameEn })}
      >
        {duplicates && (
          <div className="flex flex-col gap-4">
            <DuplicateList duplicates={duplicates} />
            <div className="flex flex-col gap-2">
              {/* Submits the form above (via form=), adding confirmDuplicate=on. */}
              <Button type="submit" form={formId} name="confirmDuplicate" value="on" size="lg" pending={pending}>
                {t("entries.duplicates.saveAnyway")}
              </Button>
              <Button type="button" variant="secondary" size="lg" onClick={() => setDismissed(state)}>
                {t("entries.duplicates.goBack")}
              </Button>
            </div>
          </div>
        )}
      </Sheet>
    </>
  );
}

function DuplicateList({ duplicates }: { duplicates: Duplicate[] }) {
  return (
    <ul className="flex flex-col divide-y divide-separator overflow-hidden rounded-control bg-fill">
      {duplicates.map((d, i) => (
        <li key={i} className="flex flex-col gap-0.5 px-4 py-3">
          <p>
            <span lang="dz">{d.dz}</span> <span className="text-label-2">· {d.en}</span>
          </p>
          <p className="text-[0.9375rem]">
            <span lang="dz">{d.form}</span>
            {d.region && <span className="text-label-2"> · {d.region}</span>}
          </p>
          <p className="text-footnote text-label-3">
            {t(`entries.status_${d.status}`)}
            {d.isMine && ` · ${t("entries.duplicates.yours")}`}
          </p>
        </li>
      ))}
    </ul>
  );
}

function FormError({ state }: { state: ActionResult<SubmitResult> | null }) {
  if (!state || state.ok || state.error.fieldErrors) return null;
  return <Notice tone="error">{state.error.message}</Notice>;
}

/** Debounced lexeme suggestions for the current Dzongkha input. */
function useSuggestions(query: string): LexemeSuggestion[] {
  const [result, setResult] = useState<{ query: string; items: LexemeSuggestion[] }>({ query: "", items: [] });
  useEffect(() => {
    if (!query.trim()) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const items = await suggestLexemesAction(query);
      if (!cancelled) setResult({ query, items });
    }, SUGGEST_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);
  // Only show results for what's in the box now.
  return result.query === query ? result.items : [];
}
