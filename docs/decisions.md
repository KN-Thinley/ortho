# Decisions

Settled in the grill-me interview on 2026-12-07. Every later design and plan document builds on these. To change one, edit this file first.

## Stack

| Item | Decision |
|---|---|
| Framework | Next.js **16.5.0** (App Router, `proxy.ts` instead of middleware, async request APIs), React 19.3, Tailwind 4.3 |
| Backend | Supabase (Postgres + Auth + Storage), `@supabase/ssr` |
| Hosting | **Vercel** |
| Validation | Zod in every Server Action and route handler |
| Types | Generated from the migrations with `supabase gen types` |

## D1. Approval workflow
- `dialect_forms.status`: `'pending' | 'approved' | 'rejected'`, default `pending`.
- Public search (`/api/search`, `/embed`, the widget) returns **approved** forms only.
- Signed-in contributors also see their own pending and rejected forms. Admins see everything.
- Admins get a **review queue**: approve, or reject with a required reason (`review_note`). `reviewed_by` and `reviewed_at` are recorded.

## D2. Editing, deleting, audit
- Contributors can edit or delete their own forms **only while `status = 'pending'`** (and resubmit rejected ones, see D12). Enforced in RLS.
- Once a form is approved, only admins can change it.
- An `audit_log` table, written by triggers on `lexemes`, `dialect_forms`, `profiles` and `contributor_dialects`, records the actor, action, table, row id, old and new values (jsonb), and the time. Only admins can read it. Nobody can write to it directly.

## D3. Variants and duplicates
- One lexeme can have **many** forms in the same dialect.
- `dialect_forms.region`: optional free text (village or region).
- Uniqueness: `(lexeme_id, dialect_id, form_norm, coalesce(region,''))` is unique.
- Before saving, the form warns about likely duplicates: the same normalized Dzongkha word plus the same normalized dialect form, regardless of region. The contributor can confirm and save anyway, unless the save would break the unique index.

## D4. Extra fields (v1)
- **Part of speech**: on `lexemes`, an enum `noun | verb | adjective | adverb | pronoun | particle | numeral | other`, nullable.
- **Audio**: one optional clip per dialect form (`dialect_forms.audio_path`).
- **Not in v1**: romanization, example sentence, notes. Search therefore covers Dzongkha script and English only. These can be added later with a migration.

## D4b. Audio details
- You can **record in the browser** (MediaRecorder: webm/opus, or mp4/aac on Safari) **or upload** a file (webm, ogg, mp3, m4a, wav).
- Limits: **30 seconds, 2 MB**.
- Clips are stored in a **private** Storage bucket `audio`, under the path `{user_id}/{dialect_form_id}.{ext}`. Contributors can write only under their own folder, and only while the form is pending.
- Playback uses short-lived **signed URLs** created on the server. Public and widget search sign URLs for approved forms only.

## D5. Stats
- Contributors see **only their own** stats: today, this week, this month, all time, and a 30-day daily trend.
- Admins see every contributor's stats, with filters for dialect and date range.
- **Weeks start on Monday** (ISO, same as `date_trunc('week')`).
- All boundaries are worked out **in Postgres** in `Asia/Thimphu` time. There's no leaderboard.

## D6. Login and onboarding
- **Email and password.** Public sign-up is turned off.
- The admin creates each user with a **temporary password** (`auth.admin.createUser`, `email_confirm: true`).
- `profiles.must_change_password = true` makes the user change their password on first login. `proxy.ts` sends them to `/change-password` until they do. When an admin resets a password, the flag is set again.
- Deactivating a user sets `profiles.is_active = false` and bans them in Auth (`ban_duration`). RLS also checks `is_active`.
- **Bootstrap:** `scripts/bootstrap-admin.ts` (run with the service role key, takes the email as an argument) and an equivalent SQL file to paste into the SQL editor.

### How to turn off public sign-ups in Supabase
Dashboard → **Authentication → Sign In / Providers** → turn off **"Allow new users to sign up"**. In the same section, keep the Email provider on. Admin-created users (`auth.admin.createUser`) still work with sign-ups off. To stay safe, also leave "Confirm email" on.

## D7. Widget access
- **Public, no login.** It shows approved words only.
- Framing is controlled by the env var `EMBED_ALLOWED_ORIGINS`, a comma-separated list that becomes `Content-Security-Policy: frame-ancestors 'self' <list>`. It's empty by default, which means only `'self'`, plus localhost in dev.
- `/api/search` is rate-limited to **30 requests a minute per IP** for anonymous callers.
- A `postMessage` protocol handles `resize`, `close`, `theme` and `defaultDialect`. Origins are checked on both sides.

## D8. Rate-limit storage
- Counters live in **Postgres**: a `rate_limits` table plus a `security definer` function `hit_rate_limit(key, limit, window_seconds)`, called with the service role from the route handler. No Redis.

## D9. Dzongkha input
- A compact **on-screen palette**, collapsed by default, under the Dzongkha and dialect fields. It has consonants, vowel signs, subjoined letters, tsheg and shad, and inserts at the cursor.
- Validation: the text must be in U+0F00–U+0FFF, plus spaces and allowed punctuation.
- Font: Noto Serif Tibetan through `next/font`. Script text gets `lang="dz"`.

## D10. Interface language
- **English only for now**, but it's **ready for translation**: every string goes through a typed dictionary (`messages/en.ts`). There are no locale routes yet.

## D11. Lexeme reuse
- Lexeme = (Dzongkha word, English meaning, part of speech). It's unique on `(dz_norm, lower(en))`.
- As the contributor types, the entry form **suggests existing lexemes**. Choosing one attaches the new form to it. Otherwise a new lexeme is created.
- Contributors **can't edit** existing lexemes. Admins can edit them and **merge** duplicates, which moves the forms over and deletes the source.
- A lexeme is visible in public search only if it has at least one approved form.

## D12. Stats basis and rejections
- The headline counts are **all non-deleted submissions**, by `created_at` in Thimphu time. A second figure shows the **approved** count.
- Rejected forms stay visible to their owner along with the reason. The owner can edit and resubmit, which sets the status back to `pending` and clears the review fields.

## Data model (confirmed, with changes to the brief)
- `dialects` (id, code, name_en, name_dz, is_active), seeded with Tshangla (`tsj`).
- `lexemes` (id, dz, dz_norm, en, en_norm, part_of_speech, created_by, created_at, updated_at).
- `dialect_forms` (id, lexeme_id, dialect_id, form, form_norm, region, audio_path, status, review_note, reviewed_by, reviewed_at, created_by, created_at, updated_at).
- `profiles` (id → auth.users, display_name, role `admin|contributor`, is_active, must_change_password).
- `contributor_dialects` (user_id, dialect_id).
- `audit_log`, `rate_limits`.
- The `*_norm` columns are kept up to date by triggers (NFC, trailing tsheg and shad removed, whitespace collapsed; for English, lower-cased). They have `pg_trgm` GIN indexes.

## Skill substitutions (these skills aren't installed on this machine)
- grill-me → the interview was run by hand.
- Superpowers (brainstorming, writing-plans, TDD, verification, code review) → the same steps are followed by hand. `/code-review` is used for review.
- pstack architect and deslop → done by hand (only `setup-pstack` is installed).
- appleui → `anthropic-skills:appleui` (installed).

## Tabular word entry (2026-12-07, migration 13)

The Add word page is a table in the layout contributors already use in Word:
No. | Dzongkha | Tshangla | English | Note. A `.docx` with that table can be
imported (read in the browser; headings matched in English or Dzongkha, order
free, optional No. column ignored); imported rows land in the table to check
before saving.

- **No.**: every entry (`dialect_forms.entry_no`) gets a permanent running
  number per dialect, allocated by trigger from `dialect_entry_counters`.
  Never reused after a delete; failed rows in a batch use no number.
- **English is optional.** `lexemes.en` is nullable; `en_norm` is `''` when
  empty, so a Dzongkha word without English is still one lexeme.
- **Note is free text** (`dialect_forms.note`, ≤ 200 chars), not mapped to
  part of speech. `lexemes.part_of_speech` stays, edited by admins on Words.
- **Repeated Tshangla spelling warns but doesn't block.** Each row shows
  "Already exists" with the matching entries' No. (from `find_form_matches`,
  which also sees others' pending entries but never who submitted), or "Also
  in row N" for repeats within the table. Only an exact repeat (same word,
  spelling and region) is refused.
- Saving is per row (`submit_entries`): valid rows save, the rest stay in the
  table with their errors. Region and audio are added afterwards from My
  entries.
