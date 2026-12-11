"use client";

import Link from "next/link";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type ChangeEvent,
  type FocusEvent,
  type KeyboardEvent,
} from "react";
import { DzPalette } from "@/components/dz/DzPalette";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Notice } from "@/components/ui/Notice";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Sheet } from "@/components/ui/Sheet";
import { cx } from "@/lib/cx";
import type { DialectDTO } from "@/lib/dal/dialects";
import type { DzMatch, EnMatch, FormMatch, MyEntry } from "@/lib/dal/entries";
import { MAX_IMPORT_BYTES } from "@/lib/docx/limits";
import { dzTerms, enTerms } from "@/lib/dz/normalize";
import { isTibetanText } from "@/lib/dz/validate";
import { draftsOf, readDrafts, restoreDrafts, writeDrafts } from "@/lib/entries/drafts";
import { entryRowSchema } from "@/lib/entries/schemas";
import { isBlankRow, matchesEntrySearch, repeatedRows } from "@/lib/entries/table";
import { t } from "@/messages";
import { checkDzAction, checkEnAction, checkFormsAction, createEntriesAction, deleteEntryAction, updateEntryRowAction } from "../actions";

const SAVE_DELAY_MS = 800;
const CHECK_DELAY_MS = 400;
const CHECK_RETRY_MS = 5000;
const LIST_LIMIT = 500;
const COLUMNS = ["dz", "form", "en", "note"] as const;
type Column = (typeof COLUMNS)[number];
type Values = Record<Column, string>;
type Status = MyEntry["status"];

/**
 * One row of the table. A row without formId is new (not saved yet); once
 * saved it keeps its place and becomes an entry with a number. `saved` holds
 * what the server has, to tell whether there is anything left to save.
 */
type Row = Values & {
  key: string;
  dialectId: number;
  formId?: number;
  entryNo?: number;
  status?: Status;
  reviewNote?: string | null;
  saved?: Values;
  saving?: boolean;
  errors?: Record<string, string[]>;
  /** Errors are shown once the row has been left (or the server refused it). */
  showErrors?: boolean;
};

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const valuesOf = (r: Values): Values => ({ dz: r.dz, form: r.form, en: r.en, note: r.note });
const sameValues = (a: Values, b: Values) => COLUMNS.every((c) => a[c].trim() === b[c].trim());
const isLocked = (r: Row) => r.status === "approved";
const hasUnsaved = (r: Row) => !isLocked(r) && (r.saved ? !sameValues(valuesOf(r), r.saved) : !isBlankRow(r));
const rowName = (r: Row) => (r.entryNo ? t("entries.table.entryLabel", { no: r.entryNo }) : t("entries.table.newRowLabel"));

function fieldErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const out: Record<string, string[]> = {};
  for (const i of issues) (out[String(i.path[0] ?? "_row")] ??= []).push(i.message);
  return out;
}

function fromEntry(e: MyEntry): Row {
  const values = { dz: e.dz, form: e.form, en: e.en ?? "", note: e.note ?? "" };
  return {
    ...values,
    key: `entry-${e.id}`,
    dialectId: e.dialectId,
    formId: e.id,
    entryNo: e.entryNo,
    status: e.status,
    reviewNote: e.reviewNote,
    saved: values,
  };
}

let seq = 0;
const blankRow = (dialectId: number, key = `new-${++seq}`): Row => ({ key, dialectId, dz: "", form: "", en: "", note: "" });

export function EntryTable({ userId, dialects, entries }: { userId: string; dialects: DialectDTO[]; entries: MyEntry[] }) {
  const [dialectId, setDialectId] = useState(String(dialects[0].id));
  const dialect = dialects.find((d) => String(d.id) === dialectId) ?? dialects[0];
  const firstKey = useId();
  const [searchText, setSearchText] = useState("");
  const searchQuery = searchText.trim();

  // Rows live in a ref as well as state: saves run after awaits and must
  // read the latest values, not the ones from the render that started them.
  const [rows, setRowsState] = useState<Row[]>(() => [blankRow(dialect.id, firstKey), ...entries.map(fromEntry)]);
  const rowsRef = useRef(rows);
  const setRows = (update: (rows: Row[]) => Row[]) => {
    rowsRef.current = update(rowsRef.current);
    setRowsState(rowsRef.current);
  };
  const patch = (key: string, change: Partial<Row>) =>
    setRows((list) => list.map((r) => (r.key === key ? { ...r, ...change } : r)));
  const find = (key: string) => rowsRef.current.find((r) => r.key === key);

  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const saveAgain = useRef(new Set<string>());
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const focusNext = useRef<string | null>(null);
  const tableRef = useRef<HTMLTableElement>(null);

  const visible = rows.filter((r) => r.dialectId === dialect.id);
  const filtered = visible.filter((row) => matchesEntrySearch(row, searchQuery));
  const formMatches = useMatches(dialect.id, visible.map((r) => r.form), checkFormsAction, formNormOf, TIBETAN, entryNoOf);
  const dzMatches = useMatches(dialect.id, visible.map((r) => r.dz), checkDzAction, dzNormOf, TIBETAN, entryNoOf);
  const enMatches = useMatches(dialect.id, visible.map((r) => r.en), checkEnAction, enNormOf, ENGLISH, entryNoOf);
  const drafts = visible.filter((r) => !r.formId);
  const formRepeats = new Map(repeatedRows(drafts, "form").map((other, i) => [drafts[i].key, other !== null]));
  const dzRepeats = new Map(repeatedRows(drafts, "dz").map((other, i) => [drafts[i].key, other !== null]));
  const enRepeats = new Map(repeatedRows(drafts, "en").map((other, i) => [drafts[i].key, other !== null]));
  /** Drop cached checks for rows whose entries just changed. */
  const forget = (changed: Pick<Values, "dz" | "form" | "en">[]) => {
    formMatches.forget(changed.map((v) => v.form));
    dzMatches.forget(changed.map((v) => v.dz));
    enMatches.forget(changed.map((v) => v.en));
  };
  const unsaved = rows.some((r) => r.saving || hasUnsaved(r));
  const columnLabel = (col: Column) => (col === "form" ? dialect.nameEn : t(`entries.table.${col}`));

  // Words not saved yet are kept in this browser (lib/entries/drafts.ts).
  // After loading, put back what an earlier visit left unsaved and save it;
  // from then on, keep the unsaved rows in step with the table.
  const draftsReady = useRef(false);
  useEffect(() => {
    if (draftsReady.current) return; // once, also under Strict Mode's re-run
    draftsReady.current = true;
    const kept = readDrafts(userId);
    if (!kept.length) return;
    const { rows: merged, restored } = restoreDrafts(rowsRef.current, kept, (id) => blankRow(id));
    if (!restored.length) return writeDrafts(userId, draftsOf(merged));
    setRows(() => merged);
    const firstDialect = merged.find((r) => r.key === restored[0])?.dialectId;
    if (firstDialect !== undefined && !merged.some((r) => r.dialectId === dialect.id && restored.includes(r.key))) {
      setDialectId(String(firstDialect));
    }
    setMessage({ tone: "success", text: t("entries.table.restored", { count: restored.length }) });
    for (const key of restored) schedule(key, 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once after hydration; reads the latest rows through rowsRef
  }, []);
  useEffect(() => {
    // rowsRef, not rows: right after a restore, rows is still the previous render's.
    if (draftsReady.current) writeDrafts(userId, draftsOf(rowsRef.current));
  }, [rows, userId]);

  // Warn before leaving with a row that isn't saved yet.
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  // Focus the Dzongkha cell of a row once it has rendered.
  useEffect(() => {
    const key = focusNext.current;
    if (!key) return;
    focusNext.current = null;
    tableRef.current?.querySelector<HTMLInputElement>(`[data-key="${key}"][data-col="dz"]`)?.focus();
  });

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  function schedule(key: string, delay = SAVE_DELAY_MS) {
    clearTimeout(timers.current.get(key));
    timers.current.set(key, setTimeout(() => void save(key), delay));
  }

  /** Saves one row if it has changes and is valid. One request per row at a time. */
  async function save(key: string) {
    clearTimeout(timers.current.get(key));
    timers.current.delete(key);
    const row = find(key);
    if (!row || isLocked(row)) return;
    if (row.saving) {
      saveAgain.current.add(key);
      return;
    }
    if (!hasUnsaved(row)) return;
    const values = valuesOf(row);
    const parsed = entryRowSchema.safeParse(values);
    if (!parsed.success) return patch(key, { errors: fieldErrors(parsed.error.issues) });

    patch(key, { saving: true, errors: undefined });
    const failed = (errors: Record<string, string[]>) => patch(key, { saving: false, errors, showErrors: true });
    if (row.formId) {
      const result = await updateEntryRowAction(row.formId, values);
      if (!result.ok) failed(result.error.fieldErrors ?? { _row: [result.error.message] });
      else patch(key, { saving: false, saved: values, status: result.data.status, reviewNote: result.data.status === "pending" ? null : row.reviewNote });
    } else {
      const result = await createEntriesAction(row.dialectId, [values]);
      const outcome = result.ok ? result.data[0] : null;
      if (!result.ok) failed({ _row: [result.error.message] });
      else if (!outcome!.ok) failed(outcome!.fieldErrors);
      else patch(key, { saving: false, saved: values, formId: outcome!.formId, entryNo: outcome!.entryNo, status: "pending" });
    }
    forget(row.saved ? [row.saved, values] : [values]);

    // Typed on while saving: save the rest.
    const now = find(key);
    if (saveAgain.current.delete(key) || (now && hasUnsaved(now) && !now.errors)) schedule(key, 0);
  }

  function change(key: string, col: Column, value: string) {
    setRows((list) =>
      list.map((r) => {
        if (r.key !== key) return r;
        const errors = r.errors ? { ...r.errors } : undefined;
        if (errors) {
          delete errors[col];
          delete errors._row;
        }
        return { ...r, [col]: value, errors: errors && Object.keys(errors).length ? errors : undefined };
      }),
    );
    schedule(key);
  }

  /** Leaving a row saves it now and shows anything still missing. */
  function onRowBlur(e: FocusEvent<HTMLTableRowElement>, key: string) {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    const row = find(key);
    if (row && hasUnsaved(row)) patch(key, { showErrors: true });
    void save(key);
  }

  /** A blank row at the top for the next word (reusing one that's already blank). */
  function newRow() {
    setSearchText("");
    const top = rowsRef.current.find((r) => r.dialectId === dialect.id);
    if (top && !top.formId && isBlankRow(top)) {
      focusNext.current = top.key;
      setRowsState([...rowsRef.current]);
      return;
    }
    const row = blankRow(dialect.id);
    focusNext.current = row.key;
    setRows((list) => [row, ...list]);
  }

  // Enter saves the row; in the top row it also starts the next word above it.
  function onCellKeyDown(e: KeyboardEvent<HTMLInputElement>, key: string) {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    e.preventDefault();
    void save(key);
    if (visible[0]?.key === key) newRow();
  }

  function remove(row: Row) {
    if (row.formId) return setDeleting(row);
    clearTimeout(timers.current.get(row.key));
    setRows((list) => {
      const left = list.filter((r) => r.key !== row.key);
      return left.some((r) => r.dialectId === dialect.id) ? left : [blankRow(dialect.id), ...left];
    });
  }

  async function onImport(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const fail = (text: string) => setMessage({ tone: "error", text });
    if (!/\.docx$/i.test(file.name) && file.type !== DOCX_MIME) return fail(t("entries.import.notDocx"));
    if (file.size > MAX_IMPORT_BYTES) return fail(t("entries.import.tooBig"));

    setImporting(true);
    try {
      // Loaded on demand: most visits never import.
      const { readDocxTable, DocxImportError, MAX_IMPORT_ROWS } = await import("@/lib/docx/table");
      let result;
      try {
        result = readDocxTable(await file.arrayBuffer());
      } catch (err) {
        return fail(err instanceof DocxImportError ? t(`entries.import.${err.code}`) : t("entries.import.unreadable"));
      }

      // New rows go on top, replacing blank new rows, and save right away.
      const imported = result.rows.map((v) => ({ ...blankRow(dialect.id), ...v }));
      setRows((list) => [...imported, ...list.filter((r) => r.formId || !isBlankRow(r))]);
      const valid = imported
        .map((r) => ({ r, parsed: entryRowSchema.safeParse(valuesOf(r)) }))
        .filter(({ r, parsed }) => {
          if (!parsed.success) patch(r.key, { errors: fieldErrors(parsed.error.issues), showErrors: true });
          return parsed.success;
        });
      let savedCount = 0;
      if (valid.length) {
        valid.forEach(({ r }) => patch(r.key, { saving: true }));
        const saved = await createEntriesAction(dialect.id, valid.map(({ r }) => valuesOf(r)));
        valid.forEach(({ r }, i) => {
          const outcome = saved.ok ? saved.data[i] : null;
          if (outcome?.ok) {
            savedCount++;
            patch(r.key, { saving: false, saved: valuesOf(r), formId: outcome.formId, entryNo: outcome.entryNo, status: "pending" });
          } else {
            const errors = outcome ? outcome.fieldErrors : { _row: [saved.ok ? t("common.error") : saved.error.message] };
            patch(r.key, { saving: false, errors, showErrors: true });
          }
        });
        forget(valid.map(({ r }) => r));
      }
      const all = savedCount === imported.length;
      setMessage({
        tone: all ? "success" : "error",
        text: [
          savedCount
            ? t("entries.table.importedSaved", { count: savedCount, file: file.name })
            : t("entries.table.imported", { count: imported.length, file: file.name }),
          all ? "" : t("entries.table.notSaved"),
          result.truncated ? t("entries.table.importTruncated", { max: MAX_IMPORT_ROWS }) : "",
        ]
          .filter(Boolean)
          .join(" "),
      });
    } finally {
      setImporting(false);
    }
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
        <Button onClick={newRow} disabled={importing}>
          <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M12 5v14M5 12h14" />
          </svg>
          {t("entries.table.newRow")}
        </Button>
        <Button variant="secondary" onClick={() => fileInput.current?.click()} pending={importing}>
          <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 15V3m0 0L7.5 7.5M12 3l4.5 4.5M4 15v4a2 2 0 002 2h12a2 2 0 002-2v-4" />
          </svg>
          {importing ? t("entries.table.importing") : t("entries.table.import")}
        </Button>
        <input ref={fileInput} type="file" accept={`.docx,${DOCX_MIME}`} onChange={onImport} className="sr-only" tabIndex={-1} aria-hidden />
        <Link href="/entries" className="ml-auto flex min-h-11 items-center rounded-control px-3 text-[0.9375rem] font-medium text-accent hover:bg-fill">
          {t("entries.viewMine")}
        </Link>
      </div>

      <div aria-live="polite" className="empty:hidden">
        {message && <Notice tone={message.tone}>{message.text}</Notice>}
      </div>

      <form
        role="search"
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
        }}
      >
        <Field
          className="min-w-0 flex-[1_1_14rem]"
          label={t("entries.table.searchLabel")}
          type="search"
          value={searchText}
          onChange={(event) => setSearchText(event.target.value)}
          placeholder={t("entries.table.searchPlaceholder", { dialect: dialect.nameEn })}
          autoComplete="off"
          spellCheck={false}
          onKeyDown={(event) => {
            if (event.key === "Enter" && event.nativeEvent.isComposing) event.preventDefault();
          }}
        />
        <Button type="submit">{t("entries.table.search")}</Button>
        {searchText && (
          <Button type="button" variant="secondary" onClick={() => setSearchText("")}>
            {t("entries.table.clearSearch")}
          </Button>
        )}
      </form>
      <p className="text-footnote text-label-3">{t("entries.table.searchHint")}</p>
      {searchQuery && (
        <p role="status" className="text-footnote text-label-2">
          {filtered.length ? t("entries.resultsCount", { count: filtered.length }) : t("entries.table.noSearchResults")}
        </p>
      )}

      <DzPalette />

      <table ref={tableRef} aria-label={t("entries.table.label")} className="w-full border-separate border-spacing-0 max-sm:block">
        <thead className="max-sm:hidden">
          <tr className="text-left text-footnote font-medium text-label-2">
            <th scope="col" className="w-24 px-2 pb-2">
              {t("entries.table.no")}
            </th>
            {COLUMNS.map((col) => (
              <th key={col} scope="col" className={cx("px-2 pb-2", col === "note" && "w-40")}>
                {columnLabel(col)}
              </th>
            ))}
            <th scope="col" className="w-24 pb-2">
              <span className="sr-only">{t("entries.status")}</span>
            </th>
          </tr>
        </thead>
        <tbody className="max-sm:flex max-sm:flex-col max-sm:gap-3">
          {filtered.map((row) => (
            <TableRow
              key={row.key}
              row={row}
              columnLabel={columnLabel}
              matches={{
                form: formMatches.matchesFor(row.form).filter((m) => m.entryNo !== row.entryNo),
                dz: dzMatches.matchesFor(row.dz).filter((m) => m.entryNo !== row.entryNo),
                en: enMatches.matchesFor(row.en).filter((m) => m.entryNo !== row.entryNo),
              }}
              repeated={{
                form: formRepeats.get(row.key) ?? false,
                dz: dzRepeats.get(row.key) ?? false,
                en: enRepeats.get(row.key) ?? false,
              }}
              disabled={importing}
              onChange={change}
              onBlur={onRowBlur}
              onKeyDown={onCellKeyDown}
              onRemove={() => remove(row)}
            />
          ))}
        </tbody>
      </table>
      {entries.length >= LIST_LIMIT && <p className="text-center text-footnote text-label-3">{t("entries.table.showing", { count: LIST_LIMIT })}</p>}

      <Sheet open={deleting !== null} onClose={() => setDeleting(null)} title={t("entries.deleteTitle")} description={t("entries.deleteBody")}>
        {deleting && (
          <DeleteEntry
            row={deleting}
            onDeleted={() => {
              setRows((list) => list.filter((r) => r.key !== deleting.key));
              forget([deleting]);
              setDeleting(null);
            }}
          />
        )}
      </Sheet>
    </div>
  );
}

const STATUS_TONE: Record<Status, string> = {
  pending: "text-label-3",
  approved: "text-success",
  rejected: "text-danger",
};

function TableRow({
  row,
  columnLabel,
  matches,
  repeated,
  disabled,
  onChange,
  onBlur,
  onKeyDown,
  onRemove,
}: {
  row: Row;
  columnLabel: (col: Column) => string;
  matches: { form: FormMatch[]; dz: DzMatch[]; en: EnMatch[] };
  repeated: { form: boolean; dz: boolean; en: boolean };
  disabled: boolean;
  onChange: (key: string, col: Column, value: string) => void;
  onBlur: (e: FocusEvent<HTMLTableRowElement>, key: string) => void;
  onKeyDown: (e: KeyboardEvent<HTMLInputElement>, key: string) => void;
  onRemove: () => void;
}) {
  const locked = isLocked(row);
  const errors = row.showErrors ? row.errors : undefined;
  const name = rowName(row);
  const rejected = row.status === "rejected" && row.reviewNote;

  return (
    <>
      <tr
        onBlur={(e) => onBlur(e, row.key)}
        className={cx(
          "align-top max-sm:grid max-sm:grid-cols-2 max-sm:gap-x-2 max-sm:gap-y-3 max-sm:rounded-card max-sm:p-3 max-sm:shadow-card",
          locked ? "max-sm:bg-success-soft" : "max-sm:bg-surface",
        )}
      >
        <th scope="row" className="px-2 pt-3 text-left font-normal max-sm:self-center max-sm:p-0">
          {row.entryNo ? (
            <>
              <span className="text-[0.9375rem] font-semibold tabular-nums">
                <span className="sm:hidden">{t("entries.table.entryLabel", { no: row.entryNo })}</span>
                <span className="max-sm:hidden">{row.entryNo}</span>
              </span>
              {row.status && <span className={cx("block text-[0.75rem] font-medium", STATUS_TONE[row.status])}>{t(`entries.status_${row.status}`)}</span>}
            </>
          ) : (
            <span className="text-[0.9375rem] text-accent">{t("entries.table.new")}</span>
          )}
          {errors?._row && <p className="mt-1 text-footnote font-medium text-danger">{errors._row.join(" ")}</p>}
        </th>
        <td className="-my-2 -mr-2 flex items-center justify-end gap-1 sm:hidden">
          <RowStatus row={row} />
          {!locked && <RemoveButton label={row.formId ? t("entries.table.deleteEntry", { row: name }) : t("entries.table.removeRow", { row: name })} onRemove={onRemove} disabled={disabled} />}
        </td>
        {COLUMNS.map((col) => {
          const colErrors = errors?.[col];
          const errorId = colErrors?.length ? `${row.key}-${col}-error` : undefined;
          const colMatches = col === "note" ? [] : matches[col];
          const colRepeated = col !== "note" && repeated[col];
          const warnId = colMatches.length || colRepeated ? `${row.key}-${col}-warn` : undefined;
          const isDz = col === "dz" || col === "form";
          return (
            <td key={col} className={cx("p-1 max-sm:p-0", col === "en" || col === "note" ? "max-sm:col-span-1" : "max-sm:col-span-2")}>
              <label className="mb-1 block text-footnote font-medium text-label-2 sm:hidden" htmlFor={`${row.key}-${col}`}>
                {columnLabel(col)}
              </label>
              {locked ? (
                <p id={`${row.key}-${col}`} lang={isDz ? "dz" : undefined} className={cx("flex min-h-11 items-center px-3", isDz ? "text-[1.125rem]" : "text-[1rem]")}>
                  {row[col]}
                </p>
              ) : (
                <input
                  id={`${row.key}-${col}`}
                  data-key={row.key}
                  data-col={col}
                  value={row[col]}
                  onChange={(e) => onChange(row.key, col, e.target.value)}
                  onKeyDown={(e) => onKeyDown(e, row.key)}
                  lang={isDz ? "dz" : undefined}
                  aria-label={t("entries.table.cell", { column: columnLabel(col), row: name })}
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
              )}
              {errorId && (
                <p id={errorId} className="mt-1 text-footnote text-danger">
                  {colErrors!.join(" ")}
                </p>
              )}
              {warnId && (
                <div id={warnId} className="mt-1 flex flex-col gap-1">
                  {colMatches.length > 0 && (
                    <p className="rounded-md bg-warning-soft px-2 py-1 text-footnote text-warning">
                      <span className="font-semibold">{t("entries.table.exists")}</span>
                      {colMatches.map((m) => (
                        <span key={m.entryNo} className="block">
                          {existsLine(col, m)}
                          {m.isMine && ` · ${t("entries.table.yours")}`}
                        </span>
                      ))}
                    </p>
                  )}
                  {colRepeated && (
                    <p className="rounded-md bg-warning-soft px-2 py-1 text-footnote font-semibold text-warning">{t("entries.table.repeated")}</p>
                  )}
                </div>
              )}
            </td>
          );
        })}
        <td className="p-1 max-sm:hidden">
          <div className="flex min-h-11 items-center justify-end gap-1">
            <RowStatus row={row} />
            {!locked && <RemoveButton label={row.formId ? t("entries.table.deleteEntry", { row: name }) : t("entries.table.removeRow", { row: name })} onRemove={onRemove} disabled={disabled} />}
          </div>
        </td>
      </tr>
      {rejected && (
        <tr className="max-sm:-mt-2 max-sm:block">
          <td colSpan={6} className="px-2 pb-2 max-sm:block max-sm:p-0">
            <p className="rounded-control bg-danger-soft px-3 py-2 text-footnote">
              <span className="font-medium text-danger">{t("entries.reviewNote")}: </span>
              {row.reviewNote}
            </p>
          </td>
        </tr>
      )}
    </>
  );
}

/** Saving / saved / not saved yet / locked, as an icon with a label. */
function RowStatus({ row }: { row: Row }) {
  const icon = (label: string, path: string, className: string) => (
    <span role="img" aria-label={label} title={label} className={cx("grid size-8 place-items-center", className)}>
      <svg aria-hidden viewBox="0 0 24 24" className="size-[1.125rem]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d={path} />
      </svg>
    </span>
  );
  if (isLocked(row)) return icon(t("entries.table.locked"), "M7 11V8a5 5 0 0110 0v3M6 11h12v9H6z", "text-success");
  if (row.saving)
    return (
      <span role="img" aria-label={t("entries.table.saving")} className="grid size-8 place-items-center">
        <span className="size-4 animate-spin rounded-full border-2 border-label-3 border-r-transparent motion-reduce:animate-none" />
      </span>
    );
  if (hasUnsaved(row)) return icon(t("entries.table.unsaved"), "M12 8v5m0 3.5v.01M12 3a9 9 0 100 18 9 9 0 000-18z", row.errors ? "text-danger" : "text-label-3");
  if (row.formId) return icon(t("entries.table.saved"), "M5 12.5l4.5 4.5L19 7.5", "text-success");
  return null;
}

function RemoveButton({ label, onRemove, disabled }: { label: string; onRemove: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      onClick={onRemove}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="grid size-11 place-items-center rounded-full text-label-3 transition-[background-color,transform] duration-150 hover:bg-fill hover:text-danger active:scale-90 disabled:opacity-40"
    >
      <svg aria-hidden viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  );
}

function DeleteEntry({ row, onDeleted }: { row: Row; onDeleted: () => void }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-3">
      {error && <Notice tone="error">{error}</Notice>}
      <p className="text-[0.9375rem]">
        <span className="tabular-nums text-label-3">{rowName(row)} · </span>
        <span lang="dz">{row.form}</span>
      </p>
      <Button
        variant="destructive"
        size="lg"
        pending={pending}
        onClick={() =>
          start(async () => {
            const result = await deleteEntryAction(row.formId!);
            if (result.ok) onDeleted();
            else setError(result.error.message);
          })
        }
      >
        {t("entries.delete")}
      </Button>
    </div>
  );
}

const formNormOf = (m: FormMatch) => m.formNorm;
const dzNormOf = (m: DzMatch) => m.dzNorm;
const enNormOf = (m: EnMatch) => m.enNorm;
const entryNoOf = (m: { entryNo: number }) => m.entryNo;
const TIBETAN = { terms: dzTerms, accept: isTibetanText };
const ENGLISH = { terms: enTerms, accept: Boolean };

/** One matching entry, showing the columns other than the one that matched. */
function existsLine(col: Column, m: Omit<FormMatch, "formNorm">): string {
  const rest = col === "dz" ? [m.form, m.en] : col === "form" ? [m.dz, m.en] : [m.dz, m.form];
  return [t("entries.table.existsNo", { no: m.entryNo }), ...rest.filter(Boolean)].join(" · ");
}

/**
 * Existing entries for the Tshangla spellings (or Dzongkha / English) in the
 * table, fetched in the background as rows change. A cell may hold several
 * words; each is checked on its own. Results are cached per normalized word
 * (including "no match"), so each is asked about once;
 * forget() drops texts whose entries just changed. A failed check isn't
 * cached: it is retried. `check`, `normOf`, `text` and `entryNoOf` must be stable references.
 */
function useMatches<M>(
  dialectId: number,
  texts: string[],
  check: (dialectId: number, texts: string[]) => Promise<M[] | null>,
  normOf: (m: M) => string,
  text: { terms: (s: string) => string[]; accept: (s: string) => boolean },
  entryNoOf: (m: M) => number,
) {
  const [cache, setCache] = useState<{ dialectId: number; byText: Map<string, M[]> }>({
    dialectId,
    byText: new Map(),
  });
  const known = cache.dialectId === dialectId ? cache.byText : new Map<string, M[]>();
  const unknown = [...new Set(texts.flatMap(text.terms))].filter((f) => text.accept(f) && !known.has(f)).sort();
  const unknownKey = unknown.join("\n");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!unknownKey) return;
    let cancelled = false;
    const asked = unknownKey.split("\n");
    const timer = setTimeout(async () => {
      const found = await check(dialectId, asked).catch(() => null);
      if (cancelled) return;
      if (found === null) {
        setTimeout(() => !cancelled && setAttempt((n) => n + 1), CHECK_RETRY_MS);
        return;
      }
      setCache((prev) => {
        const byText = new Map(prev.dialectId === dialectId ? prev.byText : []);
        for (const s of asked) byText.set(s, []);
        for (const m of found) byText.set(normOf(m), [...(byText.get(normOf(m)) ?? []), m]);
        return { dialectId, byText };
      });
    }, CHECK_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [unknownKey, dialectId, attempt, check, normOf]);

  return {
    /** Entries sharing any word of the cell, each once. */
    matchesFor: (value: string) => {
      const seen = new Set<number>();
      return text.terms(value).flatMap((term) => (known.get(term) ?? []).filter((m) => !seen.has(entryNoOf(m)) && seen.add(entryNoOf(m))));
    },
    forget: (changed: string[]) =>
      setCache((prev) => {
        const byText = new Map(prev.byText);
        for (const s of changed) for (const term of text.terms(s)) byText.delete(term);
        return { ...prev, byText };
      }),
  };
}
