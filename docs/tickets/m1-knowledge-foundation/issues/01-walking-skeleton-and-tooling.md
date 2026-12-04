# 01: Walking skeleton and tooling

Status: ready-for-agent
Blocked by: None (can start immediately)

Spec: [M1 spec](../spec.md) (Implementation and Testing Decisions), [ARCHITECTURE](../../../ARCHITECTURE.md), [ADR 0003](../../../adr/0003-sveltekit-typescript-postgres-on-fly.md), [ADR 0004](../../../adr/0004-no-effect-library.md).

## What to build

Replace the template with the real application skeleton so every later ticket starts from a green, tested base. A developer can run the SvelteKit app and see a placeholder home page, start the worker process (which connects pg-boss to Postgres), and run every quality gate locally and in CI.

This is the prefactor ticket: it removes the template code and the Effect dependency, and sets up the shared test harness (seam 1 + 2) that every later ticket uses.

## Acceptance criteria

- [ ] The template example code and the `effect` dependency are gone; nothing imports Effect.
- [ ] A SvelteKit app (TypeScript strict) renders a placeholder page; the same codebase has a separate worker entry point that starts pg-boss against the configured Postgres.
- [ ] Drizzle is set up with a migrations folder; migrations run against a local Postgres and against PGlite.
- [ ] Test harness: each test file gets a fresh PGlite database with the real migrations applied. A sample test proves it.
- [ ] A Clock port with a production adapter and a controllable fake exists, as the pattern for later ports.
- [ ] The harness checks whether PGlite supports the `unaccent` extension and the `french` text-search configuration. If not, the harness falls back to a local Postgres, and the outcome is written in the ticket's Comments.
- [ ] Lint works (missing `typescript-eslint` and `@eslint/js` packages fixed) and covers Svelte files.
- [ ] Scripts exist for typecheck, lint, test, and build; all pass.
- [ ] CI runs typecheck, lint, tests, and a check that first-load client JavaScript stays at or under about 200 KB compressed (P14).
- [ ] README's Development section describes how to run the app, the worker, and the tests.
