# 01: Walking skeleton and tooling

Status: ready-for-agent
Blocked by: None (can start immediately)

Spec: [M1 spec](../spec.md) (Implementation and Testing Decisions), [ARCHITECTURE](../../../ARCHITECTURE.md), [ADR 0003](../../../adr/0003-sveltekit-typescript-postgres-on-fly.md), [ADR 0004](../../../adr/0004-no-effect-library.md).

## What to build

Replace the template with the real application skeleton so every later ticket starts from a green, tested base. A developer can run the SvelteKit app and see a placeholder home page, start the worker process (which connects pg-boss to Postgres), and run every quality gate locally and in CI.

This is the prefactor ticket: it removes the template code and the Effect dependency, and sets up the shared test harness (seam 1 + 2) that every later ticket uses.

## Acceptance criteria

- [x] The template example code and the `effect` dependency are gone; nothing imports Effect.
- [x] A SvelteKit app (TypeScript strict) renders a placeholder page; the same codebase has a separate worker entry point that starts pg-boss against the configured Postgres.
- [x] Drizzle is set up with a migrations folder; migrations run against a local Postgres and against PGlite.
- [x] Test harness: each test file gets a fresh PGlite database with the real migrations applied. A sample test proves it.
- [x] A Clock port with a production adapter and a controllable fake exists, as the pattern for later ports.
- [x] The harness checks whether PGlite supports the `unaccent` extension and the `french` text-search configuration. If not, the harness falls back to a local Postgres, and the outcome is written in the ticket's Comments.
- [x] Lint works (missing `typescript-eslint` and `@eslint/js` packages fixed) and covers Svelte files.
- [x] Scripts exist for typecheck, lint, test, and build; all pass.
- [x] CI runs typecheck, lint, tests, and a check that first-load client JavaScript stays at or under about 200 KB compressed (P14).
- [x] README's Development section describes how to run the app, the worker, and the tests.

## Comments

**2026-12-04, implementation notes**

- **PGlite check: supported.** PGlite 0.6.1 bundles PostgreSQL 19 with the `french` text-search configuration, and ships `unaccent` as a loadable extension. A configuration copied from `french` with `unaccent` mapped before `french_stem` matches "evenement" to "événement". Tests therefore run on PGlite and need no local Postgres. Still to confirm: Fly Managed Postgres allows `CREATE EXTENSION unaccent` (ticket 23).
- **pg-boss on PGlite:** pg-boss 12 ships a `fromPglite` adapter, so worker and job tests also run on PGlite.
- **Versions forced by SvelteKit 3:** Vite 8, TypeScript 6.0, ESLint 10, Vitest 5. SvelteKit 3 no longer reads `svelte.config.js`; its options go to the `sveltekit()` Vite plugin.
- **`npm audit`:** 4 moderate findings, all from an old esbuild inside drizzle-kit (development only; the advisory concerns esbuild's dev server, which drizzle-kit does not run). The suggested fix downgrades drizzle-kit, so it is not applied.
- **Not verified here:** the worker against a real Postgres server, because none is installed on the development machine. Its start-up is tested on PGlite; against a server it was only checked to fail cleanly without `DATABASE_URL` or when the server is unreachable. CI has not run yet because the repository has no remote.
