# 02: Invite-only sign-up and sign-in (email and password)

Status: ready-for-agent
Blocked by: 01

Spec: [M1 spec](../spec.md) stories 1, 3, 4, 6, 7, 76, 77; [UX spec](../../../UX_SPEC.md) §3.1–3.2.

## What to build

An invited person can create an account with email, password and an invitation code, sign in, stay signed in on their phone, and sign out. Before the account is created they see the AI disclosure panel and confirm it. The operator creates single-use invitation codes with a command-line script.

This ticket also establishes the pattern every later operation follows: each operation takes the acting user and scopes all reads and writes to that user.

## Acceptance criteria

- [x] An operator script creates single-use invitation codes and prints them.
- [x] Sign-up with a valid unused code, email and password (at least 10 characters) creates the account and its settings (AI on, preferred language English) and marks the code used.
- [x] Missing, invalid and already-used codes show the UX spec's messages; an existing email shows "An account with this email already exists".
- [x] The disclosure panel names the AI provider and the evidence APIs and links to a full "Services we use" page; the "I understand" checkbox is required.
- [x] Sessions last 30 days and renew on use; sign-out ends the session on that device.
- [x] Signed-out visitors are sent to sign-in from any signed-in page.
- [x] The app shell has the navigation from UX spec §2 (Library, Capture, Search, Settings), with placeholder pages where later tickets fill them.
- [x] Tests cover sign-up with each code state, and that one user's session cannot act as another user.

## Comments

**2026-12-04, implementation notes**

- **Settings live on the users table** (`ai_enabled`, `preferred_language`, `disclosure_accepted_at`) instead of a separate `user_settings` table: Better Auth creates them in the same transaction as the account, so no account can exist without settings. The spec's data shape is indicative; the Account module's `getSettings` is the interface other modules use.
- **Invitation and disclosure checks run inside Better Auth** (a database hook in the sign-up transaction), so the raw `/api/auth/sign-up/email` endpoint is gated too, and a sign-up that fails for any reason (taken email, short password) does not use up the code. Codes are claimed with a conditional update, so two simultaneous sign-ups cannot share one.
- **Sign-up reveals that an email has an account** ("An account with this email already exists"), as the UX spec asks. This lets anyone check whether an email is registered; rate limiting arrives in ticket 03.
- **Better Auth logs only errors**: at lower levels it logs users' email addresses.
- **SvelteKit 3 changes met here:** `$lib` is replaced by `#lib` (package.json subpath imports, written with the file extension, e.g. `#lib/server/app.ts`); environment variables are declared and validated in `src/env.ts` and read from `$app/env/private`; `Handle` comes from `@sveltejs/kit/hooks`; `resolve()` takes route ids such as `/(auth)/sign-in`, so links are type-checked.
- **Local development without Postgres:** `DATABASE_URL=pglite:<folder>` runs the web app on PGlite (loaded lazily, excluded from the server bundle).
- **Verified end to end** on the production build (PGlite database) with curl: redirects when signed out, every sign-up message, sign-up, code reuse refused, sign-out, sign-in, 30-day HttpOnly session cookie, cross-site form post refused (403). Not verified: a real browser, and Postgres instead of PGlite.
