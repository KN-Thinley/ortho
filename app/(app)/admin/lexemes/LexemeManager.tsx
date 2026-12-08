"use client";

import { usePathname, useRouter } from "next/navigation";
import { startTransition, useActionState, useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { DzPalette } from "@/components/dz/DzPalette";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { Select } from "@/components/ui/Select";
import { Sheet } from "@/components/ui/Sheet";
import { cx } from "@/lib/cx";
import type { LexemeRow } from "@/lib/dal/review";
import { wordName } from "@/lib/entries/word";
import { PARTS_OF_SPEECH } from "@/lib/entries/schemas";
import { t } from "@/messages";
import { mergeLexemesAction, searchLexemesAction, updateLexemeAction } from "./actions";

const SEARCH_DELAY_MS = 250;

const formCount = (n: number) => (n === 1 ? t("lexemes.formsOne") : t("lexemes.forms", { count: n }));

type SheetState = { kind: "none" } | { kind: "actions" | "edit" | "merge"; row: LexemeRow };

export function LexemeManager({ rows, query, truncated }: { rows: LexemeRow[]; query: string; truncated: boolean }) {
  const [sheet, setSheet] = useState<SheetState>({ kind: "none" });
  const [notice, setNotice] = useState<string | null>(null);
  const close = () => setSheet({ kind: "none" });
  const { replace } = useRouter();
  const pathname = usePathname();
  const [searching, startSearch] = useTransition();
  const [searchText, setSearchText] = useState(query);
  const [composing, setComposing] = useState(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const value = searchText.trim();
    if (composing || value === query.trim()) return;
    searchTimer.current = setTimeout(() => {
      const url = value ? `${pathname}?q=${encodeURIComponent(value)}` : pathname;
      startSearch(() => replace(url, { scroll: false }));
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(searchTimer.current);
  }, [searchText, composing, query, pathname, replace]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (composing) return;
    clearTimeout(searchTimer.current);
    const value = searchText.trim();
    const url = value ? `${pathname}?q=${encodeURIComponent(value)}` : pathname;
    startSearch(() => replace(url, { scroll: false }));
  }

  return (
    <div className="flex flex-col gap-4">
      <form role="search" onSubmit={search} className="flex items-end gap-3">
        <Field
          className="min-w-0 flex-1"
          label={t("lexemes.searchLabel")}
          name="q"
          type="search"
          placeholder={t("lexemes.searchPlaceholder")}
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={(event) => {
            setSearchText(event.currentTarget.value);
            setComposing(false);
          }}
          maxLength={200}
          autoComplete="off"
          spellCheck={false}
          onKeyDown={(event) => {
            // Enter used to finish an IME composition must not submit the form.
            if (event.key === "Enter" && event.nativeEvent.isComposing) event.preventDefault();
          }}
        />
        <Button type="submit" pending={searching} className="shrink-0">
          {t("lexemes.search")}
        </Button>
      </form>
      {notice && <Notice tone="success">{notice}</Notice>}

      <div className={cx("transition-opacity duration-150", searching && "opacity-60")} aria-busy={searching}>
        {rows.length === 0 ? (
          <p className="rounded-card bg-surface p-8 text-center text-[0.9375rem] text-label-2">
            {query ? t("lexemes.noResults") : t("lexemes.empty")}
          </p>
        ) : (
          <ul className="divide-y divide-separator overflow-hidden rounded-card bg-surface shadow-card">
            {rows.map((row) => (
              <li key={row.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0 flex-1">
                  <p className="truncate">
                    <span lang="dz" className="text-[1.125rem]">
                      {row.dz}
                    </span>{" "}
                    {row.en && <span className="text-label-2">· {row.en}</span>}
                  </p>
                  <p className="text-footnote text-label-3">
                    {row.partOfSpeech && `${t(`entries.pos_${row.partOfSpeech}`)} · `}
                    {formCount(row.formCount)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSheet({ kind: "actions", row })}
                  aria-label={t("lexemes.actionsFor", { word: wordName(row) })}
                  className="grid size-11 shrink-0 place-items-center rounded-full text-accent transition-transform duration-150 hover:bg-fill active:scale-90"
                >
                  <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="currentColor">
                    <circle cx="5" cy="12" r="1.8" />
                    <circle cx="12" cy="12" r="1.8" />
                    <circle cx="19" cy="12" r="1.8" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {truncated && <p className="text-center text-footnote text-label-3">{t("lexemes.showing", { count: rows.length })}</p>}

      <Sheet open={sheet.kind === "actions"} onClose={close} title={sheet.kind === "actions" ? wordName(sheet.row) : ""}>
        {sheet.kind === "actions" && (
          <div className="flex flex-col gap-2">
            <Button variant="secondary" size="lg" onClick={() => setSheet({ kind: "edit", row: sheet.row })}>
              {t("lexemes.edit")}
            </Button>
            <Button variant="secondary" size="lg" onClick={() => setSheet({ kind: "merge", row: sheet.row })}>
              {t("lexemes.merge")}
            </Button>
          </div>
        )}
      </Sheet>
      <Sheet open={sheet.kind === "edit"} onClose={close} title={t("lexemes.editTitle")}>
        {sheet.kind === "edit" && <EditLexemeForm row={sheet.row} onDone={close} />}
      </Sheet>
      <Sheet
        open={sheet.kind === "merge"}
        onClose={close}
        title={t("lexemes.mergeTitle")}
        description={sheet.kind === "merge" ? t("lexemes.mergeBody", { word: wordName(sheet.row) }) : undefined}
      >
        {sheet.kind === "merge" && (
          <MergePicker
            source={sheet.row}
            onDone={(message) => {
              setNotice(message);
              close();
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

function EditLexemeForm({ row, onDone }: { row: LexemeRow; onDone: () => void }) {
  const [state, formAction, pending] = useActionState(updateLexemeAction, null);
  const [dz, setDz] = useState(row.dz);
  const [en, setEn] = useState(row.en ?? "");
  const [pos, setPos] = useState<string>(row.partOfSpeech ?? "");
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
      <input type="hidden" name="lexemeId" value={row.id} />
      <Field label={t("entries.dz")} name="dz" lang="dz" value={dz} onChange={(e) => setDz(e.target.value)} autoComplete="off" spellCheck={false} errors={errors?.dz} />
      <DzPalette />
      <Field label={t("entries.en")} name="en" value={en} onChange={(e) => setEn(e.target.value)} autoComplete="off" errors={errors?.en} />
      <Select
        label={t("entries.pos")}
        name="partOfSpeech"
        value={pos}
        onChange={(e) => setPos(e.target.value)}
        options={[{ value: "", label: t("entries.posNone") }, ...PARTS_OF_SPEECH.map((p) => ({ value: p, label: t(`entries.pos_${p}`) }))]}
      />
      <Button type="submit" size="lg" pending={pending || state?.ok === true}>
        {t("lexemes.save")}
      </Button>
    </form>
  );
}

function MergePicker({ source, onDone }: { source: LexemeRow; onDone: (message: string) => void }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ query: string; rows: LexemeRow[] }>({ query: "", rows: [] });
  const [target, setTarget] = useState<LexemeRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (!query.trim()) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const rows = await searchLexemesAction(query);
      if (!cancelled) setResults({ query, rows: rows.filter((r) => r.id !== source.id) });
    }, SEARCH_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, source.id]);
  const rows = results.query === query ? results.rows : [];

  return (
    <div className="flex flex-col gap-4">
      {error && <Notice tone="error">{error}</Notice>}
      <Field
        label={t("lexemes.mergeSearch")}
        type="search"
        placeholder={t("lexemes.searchPlaceholder")}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setTarget(null);
        }}
        autoComplete="off"
        autoFocus
      />
      {rows.length > 0 && (
        <div role="radiogroup" aria-label={t("lexemes.mergeSearch")} className="flex flex-col divide-y divide-separator overflow-hidden rounded-control bg-fill">
          {rows.map((r) => (
            <label key={r.id} className="relative flex min-h-11 cursor-pointer items-center gap-3 px-4 py-2 has-checked:bg-accent-soft has-[:focus-visible]:shadow-[var(--focus-ring)]">
              <input type="radio" name="target" checked={target?.id === r.id} onChange={() => setTarget(r)} className="sr-only" />
              <span lang="dz">{r.dz}</span>
              <span className="min-w-0 flex-1 truncate text-label-2">{r.en ?? ""}</span>
              <span className="text-footnote text-label-3">{formCount(r.formCount)}</span>
            </label>
          ))}
        </div>
      )}
      <Button
        variant="destructive"
        size="lg"
        disabled={!target}
        pending={pending}
        onClick={() =>
          target &&
          start(async () => {
            const result = await mergeLexemesAction(source.id, target.id);
            if (result.ok) onDone(t("lexemes.merged", result.data));
            else setError(result.error.message);
          })
        }
      >
        {t("lexemes.mergeConfirm")}
      </Button>
    </div>
  );
}
