/**
 * Words typed into the entry table are kept in this browser (localStorage)
 * until the database has them, so a reload, a closed tab or a crash doesn't
 * lose them. Only rows with unsaved changes are kept: new rows with text, and
 * edits to the user's own entries. Stored per user, so another account on the
 * same browser never sees them; dropped after DRAFT_TTL_MS.
 */

export type DraftValues = { dz: string; form: string; en: string; note: string };

/** A new row (no formId) or an unsaved edit to entry formId. */
export type Draft = { dialectId: number; formId?: number; values: DraftValues };

type Stored = { v: 1; savedAt: number; drafts: Draft[] };

const PREFIX = "ortho:entry-drafts:v1:";
export const DRAFT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_DRAFTS = 500;

const draftKey = (userId: string) => PREFIX + userId;

/** localStorage, or null where it can't be used (server, private mode, blocked). */
function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

const isText = (v: unknown, max = 200): v is string => typeof v === "string" && v.length <= max;

function isDraft(d: unknown): d is Draft {
  if (!d || typeof d !== "object") return false;
  const { dialectId, formId, values } = d as Record<string, unknown>;
  if (!Number.isInteger(dialectId)) return false;
  if (formId !== undefined && !Number.isInteger(formId)) return false;
  if (!values || typeof values !== "object") return false;
  const v = values as Record<string, unknown>;
  return isText(v.dz) && isText(v.form) && isText(v.en) && isText(v.note);
}

/** This user's kept drafts; [] when there are none, they expired or can't be read. */
export function readDrafts(userId: string, now = Date.now()): Draft[] {
  const store = storage();
  if (!store) return [];
  try {
    const raw = store.getItem(draftKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Partial<Stored>;
    if (parsed.v !== 1 || typeof parsed.savedAt !== "number" || !Array.isArray(parsed.drafts) || now - parsed.savedAt > DRAFT_TTL_MS) {
      store.removeItem(draftKey(userId));
      return [];
    }
    return parsed.drafts.filter(isDraft).slice(0, MAX_DRAFTS);
  } catch {
    return [];
  }
}

/** Replaces this user's kept drafts; none left removes the key. Never throws (e.g. storage full). */
export function writeDrafts(userId: string, drafts: Draft[], now = Date.now()) {
  const store = storage();
  if (!store) return;
  try {
    if (!drafts.length) store.removeItem(draftKey(userId));
    else store.setItem(draftKey(userId), JSON.stringify({ v: 1, savedAt: now, drafts: drafts.slice(0, MAX_DRAFTS) } satisfies Stored));
  } catch {
    // Best effort: the table still autosaves to the database.
  }
}

/** Removes every user's kept drafts from this browser (e.g. on sign-out). */
export function clearAllDrafts() {
  const store = storage();
  if (!store) return;
  try {
    for (const key of Object.keys(store)) if (key.startsWith(PREFIX)) store.removeItem(key);
  } catch {
    // ignore
  }
}

type RowLike = DraftValues & { key: string; dialectId: number; formId?: number; saved?: DraftValues; status?: string };

const sameValues = (a: DraftValues, b: DraftValues) =>
  a.dz.trim() === b.dz.trim() && a.form.trim() === b.form.trim() && a.en.trim() === b.en.trim() && a.note.trim() === b.note.trim();
const isBlank = (v: DraftValues) => !v.dz.trim() && !v.form.trim() && !v.en.trim() && !v.note.trim();
const valuesOf = (r: DraftValues): DraftValues => ({ dz: r.dz, form: r.form, en: r.en, note: r.note });

/** The drafts to keep for these table rows: new rows with text, and unsaved edits. */
export function draftsOf(rows: RowLike[]): Draft[] {
  return rows.flatMap((r): Draft[] => {
    if (r.status === "approved") return [];
    const values = valuesOf(r);
    if (r.formId === undefined) return isBlank(values) ? [] : [{ dialectId: r.dialectId, values }];
    return r.saved && !sameValues(values, r.saved) ? [{ dialectId: r.dialectId, formId: r.formId, values }] : [];
  });
}

/**
 * Puts kept drafts back into freshly loaded rows. An edit goes back onto its
 * entry if that is still there and editable and the edit isn't already saved;
 * new rows go on top in the order they were kept, unless an entry with exactly
 * these words was saved meanwhile. `newRow` makes a blank new row.
 * Returns the rows and the keys of the rows that got draft values back.
 */
export function restoreDrafts<R extends RowLike>(
  rows: R[],
  drafts: Draft[],
  newRow: (dialectId: number) => R,
): { rows: R[]; restored: string[] } {
  const restored: string[] = [];
  const edits = new Map(drafts.filter((d) => d.formId !== undefined).map((d) => [d.formId!, d]));
  const merged = rows.map((r) => {
    const edit = r.formId === undefined ? undefined : edits.get(r.formId);
    if (!edit || r.status === "approved" || edit.dialectId !== r.dialectId || (r.saved && sameValues(edit.values, r.saved))) return r;
    restored.push(r.key);
    return { ...r, ...edit.values };
  });

  const savedValues = rows.filter((r) => r.saved).map((r) => ({ dialectId: r.dialectId, values: r.saved! }));
  const added = drafts
    .filter((d) => d.formId === undefined && !isBlank(d.values))
    .filter((d) => !savedValues.some((s) => s.dialectId === d.dialectId && sameValues(s.values, d.values)))
    .map((d) => {
      const row = { ...newRow(d.dialectId), ...d.values };
      restored.push(row.key);
      return row;
    });
  if (!added.length) return { rows: merged, restored };

  // Restored new rows replace blank new rows of their dialect.
  const dialects = new Set(added.map((r) => r.dialectId));
  const rest = merged.filter((r) => r.formId !== undefined || !isBlank(r) || !dialects.has(r.dialectId));
  return { rows: [...added, ...rest], restored };
}
