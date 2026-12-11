# Life Library

A knowledge and lifestyle improvement app. People capture useful discoveries from everyday learning, check how credible they are against real evidence, and gradually turn a few chosen recommendations into lasting practices.

**Status:** M1 (Knowledge Foundation) implementation has started: [tickets](docs/tickets/m1-knowledge-foundation/issues/).

## Documentation

| Document | Purpose |
|----------|---------|
| [GLOSSARY.md](GLOSSARY.md) | The project's vocabulary. Read it first. |
| [docs/PRODUCT.md](docs/PRODUCT.md) | Vision and the product decisions confirmed so far |
| [docs/tickets/m1-knowledge-foundation/spec.md](docs/tickets/m1-knowledge-foundation/spec.md) | M1 spec, which is also the M1 PRD |
| [docs/UX_SPEC.md](docs/UX_SPEC.md) | M1 screens, flows, states and wording |
| [docs/AI_SPEC.md](docs/AI_SPEC.md) | M1 AI tasks: inputs, output schemas, prompt rules and checks |
| [docs/DOMAIN_MODEL.md](docs/DOMAIN_MODEL.md) | How the concepts relate, their lifecycles, and the rules that always hold |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Architecture principles and the chosen stack |
| [docs/RUNBOOK.md](docs/RUNBOOK.md) | Operations: deploy, roll back, back up, restore, invite testers |
| [docs/adr/](docs/adr/) | Architecture decision records for significant, hard-to-reverse choices |
| [docs/handoffs/](docs/handoffs/) | Exchanges with Product HQ |
| [docs/tickets/](docs/tickets/) | Specs and implementation tickets |
| [AGENTS.md](AGENTS.md) | Conventions for AI coding agents |

## Development

Requires Node 22. The stack is SvelteKit, Postgres and pg-boss on Fly.io ([ADR 0003](docs/adr/0003-sveltekit-typescript-postgres-on-fly.md)).

Copy `.env.example` to `.env` first. Without a Postgres server, set `DATABASE_URL=pglite:./.data/dev`: the web app then keeps its data in a local PGlite folder and runs the background worker itself, since a PGlite folder cannot be shared between processes. Stop the dev server before running `npm run invite` against the same folder.

AI processing needs `AI_MODEL`. With PGlite, `AI_MODEL=fake:echo` gives a stand-in that needs no API key and writes a placeholder Summary. For real output use `google:gemini-2.5-flash-lite` with `GOOGLE_GENERATIVE_AI_API_KEY` (free tier, development only: Google may use free-tier content, so use your own data only), or `anthropic:claude-haiku-5-5` with `ANTHROPIC_API_KEY`.

```sh
npm install
npm run invite         # print an invitation code to sign up with
npm run dev            # web app on http://localhost:5173
npm test               # Vitest; needs no database (uses PGlite)
npm run typecheck      # svelte-check
npm run lint
npm run build && npm run check:bundle   # first-load JS budget (P14)
```

The worker and migrations need a real Postgres:

```sh
npm run db:migrate     # apply SQL migrations in drizzle/
npm run worker         # background job process (pg-boss)
npm run invite -- 5    # operator: print 5 single-use invitation codes
```

After changing `src/lib/server/db/schema.ts`, run `npm run db:generate` to create a migration.

### Tests

Integration tests run against PGlite, an in-memory Postgres: each test file creates a fresh database with the real migrations applied (`createTestDatabase`). Ports to the outside world (the Clock and the model provider today; the content fetcher, evidence search and mailer later) each have a fake for tests.
