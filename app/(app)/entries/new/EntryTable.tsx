"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition, type ChangeEvent, type KeyboardEvent } from "react";
import { DzPalette } from "@/components/dz/DzPalette";
import { Button } from "@/components/ui/Button";
import { Notice } from "@/components/ui/Notice";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { cx } from "@/lib/cx";
import type { DialectDTO } from "@/lib/dal/dialects";
import type { FormMatch } from "@/lib/dal/entries";
import { MAX_IMPORT_BYTES } from "@/lib/docx/limits";
import { normalizeDz } from "@/lib/dz/normalize";
import { isTibetanText } from "@/lib/dz/validate";
import { MAX_ROWS } from "@/lib/entries/schemas";
import { isBlankRow, mergeImported, newRow, repeatedRows, type DraftRow } from "@/lib/entries/table";
import { t } from "@/messages";
import { checkFormsAction, createEntriesAction } from "../actions";

const CHECK_DELAY_MS = 400;
const CHECK_RETRY_MS = 5000;
const COLUMNS = ["dz", "form", "en", "note"] as const;
type Column = (typeof COLUMNS)[number];
type Saved = { key: string; entryNo: number; dz: string; form: string; en: string; note: string };
type Message = { tone: "success" | "error"; text: string };

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export function EntryTable({ dialects }: { dialects: DialectDTO[] }) {
  const [dialectId, setDialectId] = useState(String(dialects[0].id));
  const dialect = dialects.find((d) => String(d.id) === dialectId) ?? dialects[0];
  const initialKey = useId();
  const [rows, setRows] = useState<DraftRow[]>(() => [0, 1, 2].map((i) => newRow({}, `${initialKey}${i}`)));
  const [saved, setSaved] = useState<Saved[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [saving, startSaving] = useTransition();
  const [importing, setImporting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const focusNext = useRef<{ row: number; col: Column } | null>(null);
  const tableRef = useRef<HTMLTableElement>(null);

  const { matchesFor, forget } = useFormMatches(dialect.id, rows.map((r) => r.form));
  const repeats = repeatedRows(rows);
  const filled = rows.filter((r) => !isBlankRow(r)).length;
  // While a .docx is read, the table is locked so nothing typed is lost when the rows are merged.
  const locked = saving || importing;
  const columnLabel = (col: Column) => (col === "form" ? dialect.nameEn : t(`entries.table.${col}`));

  // Focus a cell once the row it lives in has rendered (Enter on the last row).
  useEffect(() => {
    const next = focusNext.current;
    if (!next) return;
    focusNext.current = null;
    tableRef.current?.querySelector<HTMLInputElement>(`[data-row="${next.row}"][data-col="${next.col}"]`)?.focus();
  });

  function update(index: number, col: Column, value: string) {
    setRows((list) =>
      list.map((r, i) => {
        if (i !== index) return r;
        const errors = r.errors ? { ...r.errors } : undefined;
        if (errors) {
          delete errors[col];
          delete errors._row;
        }
        return { ...r, [col]: value, errors: errors && Object.keys(errors).length ? errors : undefined };
      }),
    );
  }

  function addRow() {
    if (rows.length >= MAX_ROWS || locked) return;
    focusNext.current = { row: rows.length, col: "dz" };
    setRows((list) => [...list, newRow()]);
  }

  function removeRow(index: number) {
    setRows((list) => (list.length === 1 ? [newRow()] : list.filter((_, i) => i !== index)));
  }

  // Enter moves down the column, adding a row at the bottom, like a spreadsheet.
  function onCellKeyDown(e: KeyboardEvent<HTMLInputElement>, index: number, col: Column) {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    if (index + 1 < rows.length) focusNext.current = { row: index + 1, col };
    else if (rows.length < MAX_ROWS) {
      focusNext.current = { row: index + 1, col };
      setRows((list) => [...list, newRow()]);
      return;
    }
    setRows((list) => [...list]); // re-render so the focus effect runs
  }

  async function onImport(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const fail = (text: string) => setMessages([{ tone: "error", text }]);
    if (!/\.docx$/i.test(file.name) && file.type !== DOCX_MIME) return fail(t("entries.import.notDocx"));
    if (file.size > MAX_IMPORT_BYTES) return fail(t("entries.import.tooBig"));

    setImporting(true);
    try {
      // Loaded on demand: most visits never import.
      const { readDocxTable, DocxImportError } = await import("@/lib/docx/table");
      let result;
      try {
        result = readDocxTable(await file.arrayBuffer());
      } catch (err) {
        return fail(err instanceof DocxImportError ? t(`entries.import.${err.code}`) : t("entries.import.unreadable"));
      }
      const merged = mergeImported(rows, result.rows, MAX_ROWS);
      if (!merged) return fail(t("entries.import.tooManyRows", { max: MAX_ROWS }));
      setRows(merged);
      setMessages([
        { tone: "success", text: t("entries.table.imported", { count: result.rows.length, file: file.name }) },
        ...(result.truncated ? [{ tone: "error" as const, text: t("entries.table.importTruncated", { max: MAX_ROWS }) }] : []),
      ]);
    } finally {
      setImporting(false);
    }
  }

  function save() {
    if (locked) return;
    const toSend = rows.map((r, index) => ({ r, index })).filter(({ r }) => !isBlankRow(r));
    if (!toSend.length) return setMessages([{ tone: "error", text: t("entries.table.nothingToSave") }]);

    startSaving(async () => {
      const result = await createEntriesAction(
        dialect.id,
        toSend.map(({ r }) => ({ dz: r.dz, form: r.form, en: r.en, note: r.note })),
      );
      if (!result.ok) return setMessages([{ tone: "error", text: result.error.message }]);

      const savedNow: Saved[] = [];
      const errorsByKey = new Map<string, Record<string, string[]>>();
      result.data.forEach((outcome, i) => {
        const { r } = toSend[i];
        if (outcome.ok) savedNow.push({ key: r.key, entryNo: outcome.entryNo, dz: r.dz, form: r.form, en: r.en, note: r.note });
        else errorsByKey.set(r.key, outcome.fieldErrors);
      });
      const savedKeys = new Set(savedNow.map((s) => s.key));
      setSaved((list) => [...list, ...savedNow]);
      setRows((list) => {
        const left = list.filter((r) => !savedKeys.has(r.key)).map((r) => ({ ...r, errors: errorsByKey.get(r.key) }));
        return left.length ? left : [newRow()];
      });
      if (savedNow.length) forget();

      const numbers = savedNow.map((s) => s.entryNo).sort((a, b) => a - b);
      const failed = errorsByKey.size;
      setMessages([
        ...(numbers.length === 1
          ? [{ tone: "success" as const, text: t("entries.table.savedOne", { no: numbers[0] }) }]
          : numbers.length
            ? [{ tone: "success" as const, text: t("entries.table.saved", { count: numbers.length, first: numbers[0], last: numbers.at(-1)! }) }]
            : []),
        ...(failed
          ? [{ tone: "error" as const, text: failed === 1 ? t("entries.table.notSavedOne") : t("entries.table.notSaved", { count: failed }) }]
          : []),
      ]);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {dialects.length > 1 && (
        <SegmentedControl
          label={t("entries.dialect")}
          value={dialectId}
          onChange={setDialectId}
          options={dialects.map((d) => ({ value: String(d.id), label: d.nameEn }))}
        />
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={() => fileInput.current?.click()} pending={importing} disabled={saving}>
          <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5M4 15v4a2 2 0 002 2h12a2 2 0 002-2v-4" />
          </svg>
          {importing ? t("entries.table.importing") : t("entries.table.import")}
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept={`.docx,${DOCX_MIME}`}
          onChange={onImport}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
        />
        <Link
          href="/entries"
          className="ml-auto flex min-h-11 items-center rounded-control px-3 text-[0.9375rem] font-medium text-accent hover:bg-fill"
        >
          {t("entries.viewMine")}
        </Link>
      </div>

      <div aria-live="polite" className="flex flex-col gap-2 empty:hidden">
        {messages.map((m, i) => (
          <Notice key={i} tone={m.tone}>
            {m.text}
          </Notice>
        ))}
      </div>

      <table ref={tableRef} aria-label={t("entries.table.label")} className="w-full border-separate border-spacing-0 max-sm:block">
        <thead className="max-sm:hidden">
          <tr className="text-left text-footnote font-medium text-label-2">
            <th scope="col" className="w-14 px-2 pb-2">
              {t("entries.table.no")}
            </th>
            {COLUMNS.map((col) => (
              <th key={col} scope="col" className={cx("px-2 pb-2", col === "note" && "w-44")}>
                {columnLabel(col)}
              </th>
            ))}
            <th scope="col" className="w-12 pb-2">
              <span className="sr-only">{t("entries.table.removeRow", { n: "" }).trim()}</span>
            </th>
          </tr>
        </thead>
        <tbody className="max-sm:flex max-sm:flex-col max-sm:gap-3">
          {saved.map((s) => (
            <tr key={s.key} className="bg-success-soft max-sm:flex max-sm:flex-col max-sm:gap-1 max-sm:rounded-card max-sm:p-3">
              <th scope="row" className="px-2 py-2.5 text-left font-semibold whitespace-nowrap text-success sm:first:rounded-l-control">
                <span className="sm:hidden">{t("entries.entryNo", { no: s.entryNo })}</span>
                <span className="max-sm:hidden">{s.entryNo}</span>
              </th>
              {COLUMNS.map((col) => (
                <td key={col} className="px-2 py-2.5 max-sm:py-0" lang={col === "dz" || col === "form" ? "dz" : undefined}>
                  <span className="text-footnote text-label-3 sm:hidden">{columnLabel(col)}: </span>
                  {s[col]}
                </td>
              ))}
              <td className="px-2 sm:rounded-r-control">
                <svg aria-label={t("entries.status_pending")} viewBox="0 0 16 16" className="size-4 text-success max-sm:hidden" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 8.5l3 3 7-7" />
                </svg>
              </td>
            </tr>
          ))}
          {rows.map((row, index) => (
            <EditableRow
              key={row.key}
              row={row}
              index={index}
              columnLabel={columnLabel}
              matches={matchesFor(row.form)}
              repeatOf={repeats[index]}
              onChange={update}
              onKeyDown={onCellKeyDown}
              onRemove={() => removeRow(index)}
              disabled={locked}
            />
          ))}
        </tbody>
      </table>

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onClick={addRow} disabled={rows.length >= MAX_ROWS || locked}>
          {t("entries.table.addRow")}
        </Button>
        {saved.length > 0 && (
          <Button variant="plain" onClick={() => setSaved([])}>
            {t("entries.table.clearSaved")}
          </Button>
        )}
      </div>

      <DzPalette />

      <Button size="lg" onClick={save} pending={saving} disabled={importing} className="sm:self-end sm:px-8">
        {filled === 1 ? t("entries.table.saveOne") : t("entries.table.save", { count: filled })}
      </Button>
    </div>
  );
}

function EditableRow({
  row,
  index,
  columnLabel,
  matches,
  repeatOf,
  onChange,
  onKeyDown,
  onRemove,
  disabled,
}: {
  row: DraftRow;
  index: number;
  columnLabel: (col: Column) => string;
  matches: FormMatch[];
  repeatOf: number | null;
  onChange: (index: number, col: Column, value: string) => void;
  onKeyDown: (e: KeyboardEvent<HTMLInputElement>, index: number, col: Column) => void;
  onRemove: () => void;
  disabled: boolean;
}) {
  const n = index + 1;
  const rowError = row.errors?._row;
  return (
    <tr className="align-top max-sm:grid max-sm:grid-cols-2 max-sm:gap-x-2 max-sm:gap-y-3 max-sm:rounded-card max-sm:bg-surface max-sm:p-3 max-sm:shadow-card">
      <th scope="row" className="px-2 pt-3.5 text-left text-[0.9375rem] font-normal text-label-3 tabular-nums max-sm:self-center max-sm:p-0">
        <span className="sm:hidden">{t("entries.table.row", { n })}</span>
        <span className="max-sm:hidden" aria-label={t("entries.table.row", { n })}>
          {n}
        </span>
        {rowError && <p className="mt-1 text-footnote font-medium text-danger">{rowError.join(" ")}</p>}
      </th>
      <td className="-my-2 -mr-2 justify-self-end sm:hidden">
        <RemoveButton n={n} onRemove={onRemove} disabled={disabled} />
      </td>
      {COLUMNS.map((col) => {
        const errors = row.errors?.[col];
        const errorId = errors?.length ? `${row.key}-${col}-error` : undefined;
        const warnId = col === "form" && (matches.length || repeatOf !== null) ? `${row.key}-form-warn` : undefined;
        const isDz = col === "dz" || col === "form";
        return (
          <td key={col} className={cx("p-1 max-sm:p-0", col === "en" || col === "note" ? "max-sm:col-span-1" : "max-sm:col-span-2")}>
            <label className="mb-1 block text-footnote font-medium text-label-2 sm:hidden" htmlFor={`${row.key}-${col}`}>
              {columnLabel(col)}
            </label>
            <input
              id={`${row.key}-${col}`}
              data-row={index}
              data-col={col}
              value={row[col]}
              onChange={(e) => onChange(index, col, e.target.value)}
              onKeyDown={(e) => onKeyDown(e, index, col)}
              lang={isDz ? "dz" : undefined}
              aria-label={t("entries.table.cell", { column: columnLabel(col), n })}
              aria-invalid={errorId ? true : undefined}
              aria-describedby={cx(errorId, warnId) || undefined}
              placeholder={col === "note" ? t("entries.table.optional") : undefined}
              autoComplete="off"
              spellCheck={col === "en" || col === "note"}
              maxLength={200}
              disabled={disabled}
              className={cx(
                "min-h-11 w-full rounded-control bg-fill px-3 text-label placeholder:text-label-3 disabled:opacity-60",
                isDz ? "text-[1.125rem]" : "text-[1rem]",
                errorId && "outline-2 -outline-offset-2 outline-danger",
              )}
            />
            {errorId && (
              <p id={errorId} className="mt-1 text-footnote text-danger">
                {errors!.join(" ")}
              </p>
            )}
            {warnId && (
              <div id={warnId} className="mt-1 flex flex-col gap-1">
                {matches.length > 0 && (
                  <p className="rounded-md bg-warning-soft px-2 py-1 text-footnote text-warning">
                    <span className="font-semibold">{t("entries.table.exists")}</span>
                    {matches.map((m) => (
                      <span key={m.entryNo} className="block">
                        {t("entries.table.existsAs", { no: m.entryNo, dz: m.dz, en: m.en ? ` · ${m.en}` : "" })}
                        {m.isMine && ` · ${t("entries.table.yours")}`}
                      </span>
                    ))}
                  </p>
                )}
                {repeatOf !== null && (
                  <p className="rounded-md bg-warning-soft px-2 py-1 text-footnote font-semibold text-warning">
                    {t("entries.table.repeated", { n: repeatOf + 1 })}
                  </p>
                )}
              </div>
            )}
          </td>
        );
      })}
      <td className="p-1 max-sm:hidden">
        <RemoveButton n={n} onRemove={onRemove} disabled={disabled} />
      </td>
    </tr>
  );
}

function RemoveButton({ n, onRemove, disabled }: { n: number; onRemove: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      onClick={onRemove}
      disabled={disabled}
      aria-label={t("entries.table.removeRow", { n })}
      className="grid size-11 place-items-center rounded-full text-label-3 transition-[background-color,transform] duration-150 hover:bg-fill hover:text-danger active:scale-90 disabled:opacity-40"
    >
      <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  );
}

/**
 * Existing entries for the Tshangla spellings in the table, fetched in the
 * background as rows change. Results are cached per spelling (including "no
 * match"), so each spelling is asked about once; forget() clears the cache
 * after a save. A failed check isn't cached: it is retried a little later.
 */
function useFormMatches(dialectId: number, forms: string[]) {
  const [cache, setCache] = useState<{ dialectId: number; bySpelling: Map<string, FormMatch[]> }>({
    dialectId,
    bySpelling: new Map(),
  });
  const known = cache.dialectId === dialectId ? cache.bySpelling : new Map<string, FormMatch[]>();
  const unknown = [...new Set(forms.map(normalizeDz))].filter((f) => f && isTibetanText(f) && !known.has(f)).sort();
  const unknownKey = unknown.join("\n");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!unknownKey) return;
    let cancelled = false;
    const spellings = unknownKey.split("\n");
    const timer = setTimeout(async () => {
      const found = await checkFormsAction(dialectId, spellings).catch(() => null);
      if (cancelled) return;
      if (found === null) {
        setTimeout(() => !cancelled && setAttempt((n) => n + 1), CHECK_RETRY_MS);
        return;
      }
      setCache((prev) => {
        const bySpelling = new Map(prev.dialectId === dialectId ? prev.bySpelling : []);
        for (const s of spellings) bySpelling.set(s, []);
        for (const m of found) bySpelling.set(m.formNorm, [...(bySpelling.get(m.formNorm) ?? []), m]);
        return { dialectId, bySpelling };
      });
    }, CHECK_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [unknownKey, dialectId, attempt]);

  return {
    matchesFor: (form: string) => known.get(normalizeDz(form)) ?? [],
    forget: () => setCache({ dialectId, bySpelling: new Map() }),
  };
}
