# Architecture

How Life Library is built and why. The stack choices (language, framework, database, hosting) are **still under investigation**; see `docs/research/`. They will be recorded in ADRs and summarised here once accepted. The structure below does not depend on that choice.

Status: **draft**. The principles below are accepted (2026-12-04); everything else is pending.

## Principles

### 1. One application, one database, one worker

Life Library is a single deployable application with one database and one background worker process. Separate services would add deployment work, network failures, and data-consistency problems that a product of this size does not need.

The code is split into **modules** that match the domain: Discovery (capture, Sources, Categories, Tags, search), Evaluation (Claims, Evaluations, Evidence), and later Practice (M2). Each module exposes a small public interface; other modules use only that interface, never its internal tables or functions. This keeps the option of splitting a module out later without designing for it now.

### 2. AI processing is a chain of steps

Capture and AI processing are separate:

1. **Capture** saves the Discovery (and its Source, if any) and commits it. From that moment the user's data is safe, whatever happens next.
2. A **background job** then works through the processing steps:

```
extraction ──► categorization ──► Summary ──► Evaluation (one per Claim)
```

Each step records its own status (pending, running, completed, failed, skipped). A failure stops only that step and the steps that depend on it; the step can be retried on its own without repeating the ones that succeeded. The Discovery's processing status (P16) is derived from its steps.

These are steps run by one worker, not independent agents or services.

### 3. AI output is untrusted input

Every model response is validated against a strict schema before anything is saved. Evaluation results are also checked so that every cited document is one actually retrieved for that Evaluation ([ADR 0001](adr/0001-evaluations-cite-only-retrieved-evidence.md)). A response that fails validation is recorded as a failed step with the reason; it is never partly saved.

Validation failures are a normal, tested case, not a rare exception. The test suite covers malformed responses, missing content, citations that were not retrieved, and empty search results.

### 4. One internal interface for AI calls

All model calls go through one internal interface that takes a task, its input, and an output schema. The provider and model for each task are configuration (P6), so moving from a free development tier to a paid provider, or between providers, needs no change to domain code. Usage is counted at this interface, which is also where per-user quotas are enforced (P9).

## Stack

Accepted 2026-12-04. Reasons and the alternatives considered are in the linked ADRs and in `docs/research/`.

| Concern | Choice | Record |
|---|---|---|
| Language | TypeScript, strict; no Effect; Zod at external boundaries | [ADR 0003](adr/0003-sveltekit-typescript-postgres-on-fly.md), [ADR 0004](adr/0004-no-effect-library.md) |
| App and server | SvelteKit (PWA and server endpoints in one app) | ADR 0003 |
| Background jobs | pg-boss, run in a separate worker process from the same codebase | ADR 0003 |
| Database | Postgres via Drizzle; full-text search with the English and French dictionaries plus `unaccent` | ADR 0003 |
| Authentication | Better Auth: email/password and Google | ADR 0003 |
| AI calls | Vercel AI SDK behind the internal AI interface. Development: Gemini free tier, with the developer's own data only. Beta: Claude Haiku 5.5 | P32 |
| Evidence search | OpenAlex, Europe PMC, PubMed | [ADR 0005](adr/0005-m1-evidence-from-scholarly-sources-only.md) |
| Extraction | Mozilla Readability (articles), unpdf (PDFs), YouTube oEmbed plus a transcript pasted by the user | P5 |
| Email | Resend | ADR 0003 |
| Hosting | Fly.io, Toronto (`yyz`): app, worker, and Managed Postgres | ADR 0003 |
| Backups | Fly MPG's built-in backups plus a nightly `pg_dump` to separate object storage | ADR 0003 |

## Pending decisions

- Whether Postgres row-level security is added as a second layer of per-user isolation (M1 design)
- Object storage provider for the nightly backups
- Logging and error monitoring
