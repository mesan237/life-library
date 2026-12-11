# SvelteKit full-stack TypeScript, Postgres, and Fly.io Toronto

Life Library is one TypeScript codebase built with SvelteKit. It serves both the PWA and the server endpoints, and the same codebase runs a separate worker process for background jobs. Data lives in Postgres. Jobs use pg-boss, which keeps its queue in that same Postgres, so no Redis is needed. Hosting is on Fly.io in Toronto (`yyz`), where the app, the worker, and Fly Managed Postgres all run. Supporting libraries: Drizzle (database access and migrations), Better Auth (authentication), Zod (validation), the Vercel AI SDK (model calls), and Resend (email).

The deciding factor is the AI pipeline, the riskiest part of the product. The Vercel AI SDK validates model output against a schema and supports several providers through official packages. Laravel's equivalent (Prism) was pre-1.0 and did not validate output automatically (research, 2026-12-04).

## Considered Options

- **Laravel with Inertia and Svelte**: the developer already knows it, and authentication, queues, mail, and migrations come built in. Rejected because of the weaker AI tooling. Hosting was not a deciding factor: Laravel also runs on Fly.io. Laravel Cloud specifically was ruled out because its Postgres has no Canadian region.
- **Supabase**: excellent authentication and row-level security. But free projects pause and have no backups, backups start at USD 25/month, Edge Functions have time and CPU limits that rule out the AI worker, and the built-in email is not for production.
- **Separate Hono API plus a frontend**: two applications where one is enough ([ARCHITECTURE](../ARCHITECTURE.md), principle 1).
- **Cloudflare D1 / Turso (SQLite)**: SQLite's full-text search stems English only, and there is no row-level security.

## Consequences

- Each user's data is isolated in application code, by scoping every query to the user. Postgres row-level security is considered as a second layer during M1 design.
- English and French full-text search use Postgres's built-in text-search dictionaries plus `unaccent` (supported on Fly MPG).
- Fly Managed Postgres documents that backups exist but not how long they are kept, so a nightly `pg_dump` to separate object storage is part of the M1 operations work.
- African users connect to a server in Toronto. Fly has no managed Postgres in Africa, so the small-bundle requirement (P14) also limits how much slower the app feels there.
- Development cost is USD 0 (local Postgres). The beta costs about USD 10 to 12 per month: the Managed Postgres Developer plan (USD 4) and two small always-on Machines for the app and the worker (corrected 2026-12-11, ticket 23; the first estimate of USD 5 predated Fly's current Postgres prices). AI spending is separate and capped (P6).
