# Setup

## 1. Create the Supabase project (hosted)

1. Create a project at https://supabase.com/dashboard. Pick the region closest to Bhutan, for example Singapore (`ap-southeast-1`).
2. **Turn off public sign-ups:** Authentication → Sign In / Providers → turn off **"Allow new users to sign up"**. Keep the Email provider turned on.
3. Authentication → URL Configuration: set **Site URL** to your production URL, and add `http://localhost:3000` to the redirect URLs.
4. Authentication → Policies (password strength): set the minimum length to **10**.
5. Project Settings → API keys: copy the **URL**, the **publishable** key and the **secret** key into `.env.local`, using `.env.example` as the template. The secret key bypasses RLS. Never commit it or paste it into the browser.

## 2. Apply the schema

```bash
npx supabase login                      # once
npx supabase link --project-ref <ref>   # ref is in the project URL
npx supabase db push                    # applies supabase/migrations/*
npm run db:types                        # regenerate types (local stack), when migrations change
```

## 3. Make yourself the first admin

Either:

```bash
npx tsx scripts/bootstrap-admin.ts you@example.bt --name "Your Name"
```

This reads `.env.local`, creates the account if it doesn't exist (and prints a one-time temporary password), promotes it to admin, and assigns every active dialect.

Or use the SQL editor: create the user under Authentication → Users → Add user (tick "Auto Confirm User"), then run `supabase/bootstrap-admin.sql` with your email filled in.

## 4. Run the app

```bash
npm run dev
```

## Local development without the hosted project

Needs Docker Desktop running.

```bash
npx supabase start        # local stack on ports 55321–55329 (see supabase/config.jsonc)
npx supabase status       # shows the local URL and keys
npm run test:db           # pgTAP: schema, RLS, normalization, audit
npm test                  # Vitest unit tests
npm run e2e               # Playwright; starts its own dev server on :3100 using the local stack's keys
```

To point `npm run dev` at the local stack, put the local URL and keys from `supabase status` into `.env.development.local`. That file is ignored by git, and in dev it takes priority over `.env.local`.

`supabase db reset` re-applies every migration and **erases local data**.
