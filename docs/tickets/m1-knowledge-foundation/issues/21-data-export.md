# 21: Data export

Status: ready-for-agent
Blocked by: 12, 15

Spec: [M1 spec](../spec.md) story 72; P10; [UX spec](../../../UX_SPEC.md) §3.11.

## What to build

From Settings, a user downloads one JSON file containing everything they own, so they can keep it or leave.

## Acceptance criteria

- [x] The export contains every record the user owns: settings, Captures, Sources, Discoveries, Categories, Tags, Notes, Claims, Evaluations, Evidence, processing statuses and AI usage totals.
- [x] It contains no other user's data and no secrets (password hashes, session tokens).
- [x] The file has a format version and export date.
- [x] Tests check completeness against a seeded library and isolation from a second user.

## Comments

**2026-12-11, implementation notes**

- **Operation:** `exportUserData(db, userId, now)` in the Account module (`account/export.ts`). It reads each user-owned table with its columns listed one by one, so a secret or internal column can only reach the file if someone adds it on purpose. Every query filters on the user's id. It returns null for an unknown user.
- **Format** (`formatVersion: 1`): `format: "life-library-export"`, `formatVersion`, `exportedAt`, `account` (id, email, name, created and disclosure-accepted dates, and the sign-in methods by provider only), `settings`, and then one array per record type: `captures`, `sources`, `categories`, `tags`, `discoveries` (each with its `tagIds`), `notes`, `claims`, `processingSteps`, `extractionRuns`, `evaluations`, `evidence`, and `aiUsage.byMonth` (calls, tokens and cost per calendar month in UTC, counted the way the quota is). Records refer to each other by id. Dates are ISO strings.
- **Left out on purpose:** password hashes and OAuth tokens (the `accounts` table), sessions, verification and invitation codes, the search document, idempotency keys, normalised URLs, retry counters and scheduling times. Single AI call rows are summarised into the monthly totals, as the ticket asks.
- **Guard for future tables:** a test lists every schema table with a user id column and fails unless the table is exported or listed in `EXPORT_EXCLUDED_TABLES` with a reason. A future table can't be silently missing from the export, and ticket 22's purge can use the same list.
- **Download:** Settings gains a "Your data" panel with "Export my data". It links to `GET /settings/export`, which redirects to sign-in without a session and otherwise returns `life-library-export-YYYY-MM-DD.json` as an attachment with `Cache-Control: no-store`. A GET is safe here: it changes nothing, and another site that triggers it can't read the file.
- **Tests:** `export.test.ts` (6 tests) seeds a library touching every table for user A and a second library for user B, with password hashes, OAuth and session tokens planted. It checks the format fields; every record type, with ids linking up; the monthly AI totals at a month boundary in UTC; that nothing of B's and no secret or internal column appears anywhere in A's file; null for an unknown user; and the table guard. Playwright `e2e/export.spec.ts` checks the real download (file name, format, the user's Capture) and the redirect when signed out.
- **Size:** the file is built in memory. That is fine for M1 libraries. If libraries grow very large it should be streamed.
