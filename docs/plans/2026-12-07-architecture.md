# Architecture Sketch

This is a review document. Names and signatures are binding once you approve them. Function bodies are sketched only where the logic matters for review.

## 1. Folder structure

```
app/
  layout.tsx                    # <html lang="en">, fonts (Inter-ish system stack + Noto Serif Tibetan), theme
  globals.css
  (auth)/
    login/page.tsx              # + actions.ts
    change-password/page.tsx    # + actions.ts
  (app)/
    layout.tsx                  # shell: nav, <Suspense> user menu
    dashboard/page.tsx          # my stats + trend
    entries/page.tsx            # my entries
    entries/new/page.tsx
    entries/[id]/edit/page.tsx
    entries/actions.ts
    search/page.tsx
    admin/
      layout.tsx                # requireAdmin() → notFound()
      users/page.tsx  users/actions.ts
      review/page.tsx review/actions.ts
      lexemes/page.tsx lexemes/actions.ts
      stats/page.tsx
      embed/page.tsx            # snippet + live preview
  embed/
    layout.tsx                  # bare, transparent bg, no nav
    page.tsx
  api/search/route.ts
proxy.ts
components/
  ui/                           # appleui primitives: Button, Field, Sheet, Card, SegmentedControl, Toast…
  dz/  DzText.tsx  DzInput.tsx  DzPalette.tsx
  entries/ EntryForm.tsx LexemeSuggest.tsx DuplicateDialog.tsx AudioRecorder.tsx AudioPlayer.tsx
  search/  SearchBox.tsx SearchResults.tsx Highlight.tsx
  stats/   StatCards.tsx TrendChart.tsx
lib/
  supabase/ server.ts browser.ts admin.ts database.types.ts
  dal/      session.ts users.ts entries.ts lexemes.ts stats.ts review.ts audio.ts
  search/   server.ts highlight.ts
  dz/       validate.ts normalize.ts palette-keys.ts
  embed/    protocol.ts csp.ts
  rate-limit.ts
  action-result.ts
  env.ts                        # zod-parsed env; server/public split
messages/ en.ts  index.ts
public/   widget.js  widget-demo.html
scripts/  bootstrap-admin.ts
supabase/
  config.jsonc                  # CLI 3.x format; local ports moved to 553xx
  migrations/ 20261207000001_extensions_enums.sql … (one file per plan task)
  tests/      *.test.sql (pgTAP)
  bootstrap-admin.sql
tests/      unit/**  e2e/**
docs/
```

## 2. Database schema (DDL sketch)

```sql
-- extensions / enums
create extension if not exists pg_trgm with schema extensions;
create type public.user_role      as enum ('admin','contributor');
create type public.form_status    as enum ('pending','approved','rejected');
create type public.part_of_speech as enum ('noun','verb','adjective','adverb','pronoun','particle','numeral','other');

-- Tibetan-script domain (shared by dz + form)
create domain public.dz_text as text
  check (value ~ '^[ༀ-࿿​ ]+$' and length(btrim(value)) between 1 and 200);

create table public.dialects (
  id         smallint generated always as identity primary key,
  code       text not null unique,            -- 'tsj' (ISO 639-3 Tshangla)
  name_en    text not null,
  name_dz    public.dz_text not null,
  is_active  boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.profiles (
  id                   uuid primary key references auth.users on delete cascade,
  display_name         text not null check (length(btrim(display_name)) between 1 and 80),
  role                 public.user_role not null default 'contributor',
  is_active            boolean not null default true,
  must_change_password boolean not null default true,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create table public.contributor_dialects (
  user_id    uuid     references public.profiles on delete cascade,
  dialect_id smallint references public.dialects on delete cascade,
  primary key (user_id, dialect_id)
);

create table public.lexemes (
  id             bigint generated always as identity primary key,
  dz             public.dz_text not null,
  dz_norm        text not null,               -- trigger-maintained
  en             text not null check (length(btrim(en)) between 1 and 200),
  en_norm        text not null,               -- trigger-maintained
  part_of_speech public.part_of_speech,
  created_by     uuid not null references public.profiles default auth.uid(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (dz_norm, en_norm)
);

create table public.dialect_forms (
  id          bigint generated always as identity primary key,
  lexeme_id   bigint   not null references public.lexemes on delete cascade,
  dialect_id  smallint not null references public.dialects,
  form        public.dz_text not null,
  form_norm   text not null,                  -- trigger-maintained
  region      text check (region is null or length(btrim(region)) between 1 and 80),
  audio_path  text,
  status      public.form_status not null default 'pending',
  review_note text,
  reviewed_by uuid references public.profiles,
  reviewed_at timestamptz,
  created_by  uuid not null references public.profiles default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint rejected_needs_note check (status <> 'rejected' or review_note is not null)
);
create unique index dialect_forms_unique_variant
  on public.dialect_forms (lexeme_id, dialect_id, form_norm, coalesce(region, ''));
create index on public.dialect_forms (created_by, created_at);   -- stats
create index on public.dialect_forms (status, created_at);       -- review queue

-- search
create index lexemes_dz_trgm  on public.lexemes       using gin (dz_norm   extensions.gin_trgm_ops);
create index lexemes_en_trgm  on public.lexemes       using gin (en_norm   extensions.gin_trgm_ops);
create index forms_form_trgm  on public.dialect_forms using gin (form_norm extensions.gin_trgm_ops);

create table public.audit_log (
  id         bigint generated always as identity primary key,
  actor      uuid,
  action     text not null check (action in ('INSERT','UPDATE','DELETE')),
  table_name text not null,
  row_id     text not null,
  old_data   jsonb,
  new_data   jsonb,
  at         timestamptz not null default now()
);

create table public.rate_limits (
  key          text not null,
  window_start timestamptz not null,
  hits         int not null default 0,
  primary key (key, window_start)
);
```

### SQL functions

| Function | Kind | Purpose |
|---|---|---|
| `normalize_dz(text) → text` | immutable | in this order: map U+0F0C→U+0F0B, drop U+200B → NFC → collapse runs of the explicit whitespace class (`WS_CLASS` in `lib/dz/normalize.ts`) to one space + trim → strip trailing U+0F0B, U+0F0D–U+0F12, U+0F14, spaces (not `ཿ`, which occurs inside words) |
| `normalize_en(text) → text` | immutable | NFC → collapse `WS_CLASS` whitespace + trim → `lower()` |
| `set_norm_columns()` | trigger | fills `*_norm`, bumps `updated_at` |
| `is_admin()`, `is_active_user()` | stable, security definer, `search_path=''` | reads `profiles` for `auth.uid()` |
| `can_write_dialect(smallint)` | stable, security definer | active user + (admin or has a `contributor_dialects` row) |
| `handle_new_user()` | trigger on `auth.users`, security definer | inserts the profile from `raw_user_meta_data.display_name` |
| `complete_password_change()` | security definer | clears the caller's own `must_change_password` |
| `guard_form_update()` | trigger | non-admin: can't change `created_by`/`status`/`review_*`; editing a `rejected` form sets it back to `pending` and clears the review fields |
| `audit_trigger()` | trigger, security definer | writes `audit_log` |
| `submit_entry(p_dialect, p_form, p_region, p_lexeme_id, p_dz, p_en, p_pos) → bigint` | security invoker | find or create the lexeme, insert the form, return form id |
| `find_duplicates(p_dialect, p_dz, p_form) → setof dup_row` | security invoker | same `dz_norm` + `form_norm` + dialect |
| `suggest_lexemes(p_dz text, p_limit int) → setof lexeme_suggestion` | security invoker | prefix/trigram on `dz_norm` |
| `review_form(p_id, p_decision form_status, p_note) → void` | security definer, asserts `is_admin()` | approve/reject |
| `merge_lexemes(p_from, p_into) → void` | security definer, asserts `is_admin()` | move the forms (skipping unique conflicts → error), delete the source |
| `contributor_stats(p_user uuid default auth.uid(), p_dialect smallint default null, p_now timestamptz default now())` → `(today, week, month, all_time, today_approved, week_approved, month_approved, all_time_approved)` | stable, invoker; raises unless `p_user = auth.uid() or is_admin()` | |
| `contributor_trend(p_user, p_from date, p_to date, p_dialect, p_now)` → `(day date, submitted int, approved int)` | stable, invoker | `generate_series` in Thimphu time |
| `admin_stats(p_from date, p_to date, p_dialect, p_now)` → one row per contributor: id, name, is_active, the 4 period counts, range count, approved count | stable, definer, asserts admin | |
| `search_entries(p_q text, p_dialect smallint default null, p_public bool default true, p_limit int default 20)` → `search_row` | stable, **definer** | visibility: `status='approved' or (not p_public and (is_admin() or created_by=auth.uid()))` |
| `hit_rate_limit(p_key text, p_limit int, p_window_s int)` → `(allowed bool, remaining int, reset_at timestamptz)` | definer; `execute` granted to `service_role` only | upsert + cleans up old rows |

Thimphu boundaries (the same pattern is used in every stats function):
```sql
local_now := p_now at time zone 'Asia/Thimphu';                         -- timestamp (no tz)
today_start := date_trunc('day',   local_now) at time zone 'Asia/Thimphu'; -- back to timestamptz
week_start  := date_trunc('week',  local_now) at time zone 'Asia/Thimphu'; -- ISO → Monday
month_start := date_trunc('month', local_now) at time zone 'Asia/Thimphu';
-- count where created_at >= today_start  (index-friendly: compares timestamptz)
```

### RLS matrix

`A` = admin, `C` = active contributor, `C*` = active contributor assigned to that dialect, `own` = `created_by = auth.uid()`. Inactive users fail every `is_active_user()` check, so they can do nothing. `anon` has **no direct table access**: public search goes only through `search_entries` (definer).

| Table | select | insert | update | delete |
|---|---|---|---|---|
| dialects | everyone (anon too) | A | A | A |
| profiles | own, A | (trigger only) | A | — (Auth cascade) |
| contributor_dialects | own, A | A | A | A |
| lexemes | C, A | C (`created_by = uid`) | A | A |
| dialect_forms | A; own; C where `status='approved'` | C* own, `status='pending'` | A; C* own where `status in (pending,rejected)`, check `status='pending'` | A; own where `status in (pending,rejected)` |
| audit_log | A | — | — | — |
| rate_limits | — | — | — | — |
| storage `audio` | A; own folder; signed URLs for the public | own folder `{uid}/…` and the form is own+pending | same | same |

## 3. TypeScript types

```ts
// lib/supabase/database.types.ts — generated. Domain aliases on top:
export type Role = Database['public']['Enums']['user_role']
export type FormStatus = Database['public']['Enums']['form_status']
export type PartOfSpeech = Database['public']['Enums']['part_of_speech']

// lib/action-result.ts
export type ActionResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: { code: 'validation' | 'forbidden' | 'conflict' | 'not_found' | 'rate_limited' | 'server';
                          message: string; fieldErrors?: Record<string, string[]> } }

// lib/dal/session.ts
export type SessionUser = { id: string; email: string; displayName: string; role: Role;
                            isActive: boolean; mustChangePassword: boolean; dialectIds: number[] }

// lib/dal/entries.ts
export type EntryDTO = {
  id: number; status: FormStatus; reviewNote: string | null
  dialect: { id: number; code: string; nameEn: string; nameDz: string }
  lexeme: { id: number; dz: string; en: string; partOfSpeech: PartOfSpeech | null }
  form: string; region: string | null; audioUrl: string | null
  createdAt: string; createdBy: { id: string; displayName: string }
}
export type DuplicateHit = { formId: number; lexemeId: number; dz: string; en: string; form: string; region: string | null; status: FormStatus }
export type LexemeSuggestion = { id: number; dz: string; en: string; partOfSpeech: PartOfSpeech | null; formCount: number }

// lib/dal/stats.ts
export type PeriodCounts = { today: number; week: number; month: number; allTime: number }
export type ContributorStats = { submitted: PeriodCounts; approved: PeriodCounts }
export type TrendPoint = { day: string /* YYYY-MM-DD Thimphu */; submitted: number; approved: number }
export type AdminStatsRow = { userId: string; displayName: string; isActive: boolean } & ContributorStats & { inRange: number }

// lib/search/server.ts
export type SearchScope = 'public' | 'member'
export type SearchHit = {
  formId: number; lexemeId: number
  dz: string; en: string; form: string; region: string | null; partOfSpeech: PartOfSpeech | null
  dialect: { code: string; nameEn: string; nameDz: string }
  status: FormStatus; audioUrl: string | null
  matchedField: 'dz' | 'en' | 'form'; score: number
}
export type SearchResponse = { q: string; hits: SearchHit[] }

// lib/embed/protocol.ts
export const NS = 'ortho:v1' as const
export type HostToFrame = { ns: typeof NS } & ({ type: 'theme'; value: 'light' | 'dark' | 'auto' } | { type: 'dialect'; value: string })
export type FrameToHost = { ns: typeof NS } & ({ type: 'ready' } | { type: 'resize'; height: number } | { type: 'close' })
export function isHostToFrame(x: unknown): x is HostToFrame
export function isFrameToHost(x: unknown): x is FrameToHost
```

## 4. Zod schemas (`lib/schemas.ts`)

```ts
export const dzText = z.string().trim().min(1).max(200).refine(isTibetanText, 'dz.invalid')
export const createUserSchema = z.object({
  displayName: z.string().trim().min(1).max(80), email: z.email(),
  tempPassword: z.string().min(10).max(72), role: z.enum(['admin','contributor']),
  dialectIds: z.array(z.coerce.number().int().positive()).default([]) })
export const entrySchema = z.object({
  dialectId: z.coerce.number().int().positive(),
  lexemeId: z.coerce.number().int().positive().optional(),
  dz: dzText, en: z.string().trim().min(1).max(200), partOfSpeech: z.enum([...]).nullable(),
  form: dzText, region: z.string().trim().max(80).nullable(), confirmDuplicate: z.boolean().default(false) })
export const reviewSchema = z.object({ formId: z.coerce.number().int().positive(),
  decision: z.enum(['approved','rejected']), note: z.string().trim().max(500).optional() })
  .refine(v => v.decision === 'approved' || !!v.note, { path: ['note'], message: 'review.noteRequired' })
export const searchQuerySchema = z.object({ q: z.string().trim().min(1).max(64), dialect: z.string().max(16).optional() })
export const statsFilterSchema = z.object({ from: z.iso.date(), to: z.iso.date(), dialectId: z.coerce.number().int().positive().optional() })
```

## 5. Server Actions (all `'use server'`, all return `ActionResult`)

```ts
// (auth)/login/actions.ts
signIn(prev: ActionResult, form: FormData): Promise<ActionResult>            // → redirect('/dashboard' | '/change-password')
signOut(): Promise<void>
// (auth)/change-password/actions.ts
changePassword(prev, form): Promise<ActionResult>                           // updateUser + complete_password_change() + admin app_metadata sync

// admin/users/actions.ts            (each starts with requireAdmin())
createUser(prev, form): Promise<ActionResult<{ userId: string; tempPassword: string }>>
updateUser(prev, form): Promise<ActionResult>                               // name, role, dialectIds
setUserActive(userId: string, active: boolean): Promise<ActionResult>       // profile + auth ban + app_metadata
resetPassword(userId: string): Promise<ActionResult<{ tempPassword: string }>>

// entries/actions.ts
suggestLexemes(dz: string): Promise<ActionResult<LexemeSuggestion[]>>
checkDuplicates(input: { dialectId: number; dz: string; form: string }): Promise<ActionResult<DuplicateHit[]>>
createEntry(prev, form): Promise<ActionResult<{ formId: number }>>          // conflict if dups && !confirmDuplicate
updateEntry(prev, form): Promise<ActionResult>
deleteEntry(formId: number): Promise<ActionResult>
createAudioUploadUrl(formId: number, mime: string, bytes: number): Promise<ActionResult<{ path: string; token: string }>>
attachAudio(formId: number, path: string): Promise<ActionResult>
removeAudio(formId: number): Promise<ActionResult>

// admin/review/actions.ts
reviewForm(prev, form): Promise<ActionResult>
// admin/lexemes/actions.ts
updateLexeme(prev, form): Promise<ActionResult>
mergeLexemes(fromId: number, intoId: number): Promise<ActionResult>
```

## 6. Routes and DAL

```ts
// app/api/search/route.ts
export async function GET(req: NextRequest): Promise<Response>
//  200 SearchResponse | 400 {error} | 429 {error} + Retry-After
//  Anonymous → scope 'public', rate limited by IP (x-forwarded-for first hop).
//  Signed-in → scope 'member', not rate-limited.
//  Cache-Control: public, s-maxage=30 for anonymous only.

// lib/search/server.ts   (server-only)
export async function searchEntries(opts: { q: string; dialect?: string; scope: SearchScope; limit?: number }): Promise<SearchHit[]>

// lib/rate-limit.ts      (server-only)
export async function hitRateLimit(key: string, limit: number, windowSeconds: number): Promise<{ allowed: boolean; remaining: number; resetAt: Date }>

// lib/dal/session.ts     (server-only, React cache())
export const getCurrentUser: () => Promise<SessionUser | null>
export async function requireUser(): Promise<SessionUser>     // redirect('/login')
export async function requireAdmin(): Promise<SessionUser>    // notFound()

// lib/dal/stats.ts
getMyStats(dialectId?: number): Promise<ContributorStats>
getMyTrend(days?: number): Promise<TrendPoint[]>
getAdminStats(f: { from: string; to: string; dialectId?: number }): Promise<AdminStatsRow[]>

// lib/dal/entries.ts
listMyEntries(f: { status?: FormStatus; cursor?: number }): Promise<{ items: EntryDTO[]; nextCursor: number | null }>
getEntry(id: number): Promise<EntryDTO | null>
listReviewQueue(f: { dialectId?: number; cursor?: number }): Promise<{ items: EntryDTO[]; nextCursor: number | null }>

// proxy.ts
export async function proxy(request: NextRequest): Promise<NextResponse>
export const config = { matcher: ['/((?!_next/static|_next/image|favicon.ico|widget\\.js|widget-demo\\.html|embed|api/search|.*\\.(?:svg|png|jpg|woff2?)$).*)'] }
// Pure decision fn for testing:
export function routeDecision(path: string, claims: { sub?: string; mustChange?: boolean; active?: boolean } | null): 'next' | { redirect: string }

// lib/embed/csp.ts — used by next.config.ts headers()
export function frameAncestors(envValue: string | undefined, dev: boolean): string
```

## 7. Env (`lib/env.ts`)

| Var | Scope | Notes |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | public | |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public | publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | **server-only** | read only in `lib/supabase/admin.ts` (`import "server-only"`) |
| `NEXT_PUBLIC_SITE_URL` | public | used by widget.js and the snippet |
| `EMBED_ALLOWED_ORIGINS` | server | comma-separated `https://…` origins |

## 8. Widget embed snippet (target)

```html
<script src="https://YOUR-APP/widget.js" data-dialect="tsj" data-theme="auto" data-position="bottom-right" defer></script>
```
