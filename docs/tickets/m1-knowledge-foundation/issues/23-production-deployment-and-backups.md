# 23: Production deployment and backups

Status: ready-for-human
Blocked by: 02

Spec: [M1 spec](../spec.md) stories 78–80; P6; [ARCHITECTURE](../../../ARCHITECTURE.md) (Stack, Pending decisions); [ADR 0003](../../../adr/0003-sveltekit-typescript-postgres-on-fly.md).

## What to build

The app and the worker run on Fly.io in Toronto with Fly Managed Postgres, so beta testers can be invited. Data is backed up nightly to storage separate from the database host, and AI spending has a hard limit at the provider.

Human because it needs accounts, payment details and two open decisions: the object-storage provider for backups, and logging and error monitoring.

## Acceptance criteria

- [x] The operator chooses the object-storage provider and the logging approach; both are recorded (ADR or ARCHITECTURE update).
- [ ] App and worker are deployed to Fly.io `yyz` with Managed Postgres; migrations run on deploy.
- [ ] All secrets are in Fly secrets; none are in the repository.
- [ ] A nightly `pg_dump` goes to the separate object storage, and one restore has been tested.
- [ ] The AI provider account has a hard spending limit (about USD 10/month, P6), and the app's global cap is set below it.
- [x] Structured logs record ids, step kinds, statuses and error categories, never user content.
- [x] A short runbook covers deploy, rollback, restore and creating invitations.

## Comments

### 2026-12-11: repository side done; the deployment itself is the operator's

Decisions (operator, 2026-12-11, all accepted as recommended):

1. Backups go to **Backblaze B2, CA-East (Toronto)**: a different company from Fly, data stays in Canada, first 10 GB free. Tigris (tied to Fly) and Cloudflare R2 (no Canadian region) were rejected.
2. Each dump is **encrypted with `age`** before upload; the private key stays offline with the operator. A B2 lifecycle rule deletes dumps after 30 days.
3. The dump runs in a **daily scheduled Fly Machine in its own app** (`ops/backup/`), so the app image carries no database tools and the B2 key isn't in the app's secrets.
4. **Managed Postgres Developer plan** (USD 4/month: standby replica, daily backup kept 1 day, no point-in-time restore, 20 connections). Basic is USD 38/month. The nightly dumps give the history the plan lacks.
5. **One Fly app, two process groups** (`web`, `worker`), one always-on 512 MB Machine each; migrations via `release_command`.
6. **Logs only** during the beta (`fly logs`, Fly's log viewer); no Sentry or similar until before public launch.
7. Anthropic hard limit **USD 10/month**, `AI_GLOBAL_MONTHLY_CAP_USD=8`.
8. Start on `<app>.fly.dev`.

The ADR 0003 cost estimate was corrected from about USD 5 to about USD 10 to 12 per month (operator agreed).

Recorded in [ADR 0006](../../../adr/0006-backups-on-backblaze-b2-and-logs-without-monitoring.md) and ARCHITECTURE (Stack; the two pending decisions removed).

What was built:

- `Dockerfile` (two stages; production dependencies only; `tsx` moved to `dependencies` because it runs the worker, migrations and the invitation script), `.dockerignore` (no `.env`, `.data`, `.git`), `fly.toml` (`yyz`, `release_command`, `web`/`worker`, `/health` check, non-secret settings in `[env]`, including `ORIGIN` so form posts pass SvelteKit's origin check behind Fly's proxy).
- **Connection limits** (`CONNECTION_LIMITS` in `db/index.ts`): web 4 + 2 for pg-boss, worker 4 + 3, scripts 1, to stay within the Developer plan's 20.
- **`/health`**: answers `ok`; it goes through the server hook, so it fails while the app can't reach its database.
- **Start-up retry:** `getApp()` used to keep a failed start for good, so one database hiccup at boot left the web process answering 500 until restarted. It now closes the connections it opened, forgets the failure, and the next request tries again (`web.start_failed`). Checked with an unreachable database (three requests, three retries); the recovery itself, a start that succeeds after failing, has not been run against a real Postgres.
- **No user content in error logs:** SvelteKit's default `handleError` and Node's default crash output print the whole error, and a failed query's message includes its parameters. `hooks.server.ts` now logs `web.request_failed` with the error class and route pattern only; the worker logs `worker.uncaught_exception` / `worker.unhandled_rejection` the same way and exits so Fly restarts it. Every existing `log` call was checked: ids, kinds, statuses, counts and categories only.
- `ops/backup/`: `backup.sh` (pg_dump → age → rclone, uploaded as `.partial` and renamed only when every step succeeded; JSON log lines `backup.started` / `backup.done` / `backup.failed`), `restore.sh` (refuses the live `DATABASE_URL`; prints row counts), image based on `postgres:18` (its `pg_dump` reads Postgres 16 to 18).
- [docs/RUNBOOK.md](../../../RUNBOOK.md): setup, deploy, rollback, backups, restore, invitations, the log events to watch, and weekly checks. Steps not yet run are marked "first run: check".

Checks: typecheck, lint, 285 unit tests, 11 Playwright tests (new: `health.spec.ts`), build, `check:bundle` (46.5 KB of 200 KB). The build output holds none of the build-time placeholder values. Docker isn't installed on the development machine, so the image was not built here; instead the runtime stage was reproduced by hand (production-only `npm ci`, the same copied folders): `node build` serves, and the worker, the migration and the invitation script all load and fail only on the unreachable database, logging categories only. `backup.sh` was run against stand-in commands: success renames the upload; a failed `pg_dump` logs `backup.failed`, exits 1 and renames nothing.

Left for the operator (runbook, "One-time setup"): Fly account and payment, the Postgres cluster, secrets, first deploy, the B2 bucket and key, the age key, the backup Machine, the Anthropic limit, and one restore test, whose date goes here. The first `fly deploy` is also the first real image build.

