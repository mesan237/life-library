# 08: AI gateway, processing chain and Summary

Status: ready-for-agent
Blocked by: 04

Spec: [M1 spec](../spec.md) stories 8–10, 37–40, 43, 44; "Processing steps and statuses"; [AI spec](../../../AI_SPEC.md) §1, §2, §3.4, §4; [UX spec](../../../UX_SPEC.md) §3.6, §3.11, §4.

## What to build

After a manual Capture, the worker processes the Discovery and the user sees a short Summary in the AI panel. While it runs, the page shows its status. If it fails or is skipped, the user sees why and can retry that step alone. The user can turn AI off and choose the language of AI text in Settings.

This ticket builds the machinery every later AI step uses: the AI gateway, the model-provider port and its scripted fake, metering, the per-step status model, automatic retries and reason codes.

## Acceptance criteria

- [x] The AI gateway runs a named task with input and a Zod schema, picks provider and model from configuration, validates output, writes one usage row per call (tokens and estimated cost, never content), and returns typed reasons instead of throwing.
- [x] Model-provider port: Vercel AI SDK adapter plus a scripted fake.
- [x] Each Discovery has processing steps with status and reason; its processing status is derived as the spec describes.
- [x] Capturing queues processing through pg-boss; the worker runs the Summary step (per AI spec §3.4) and saves the result in the same transaction that completes the step.
- [x] Transient errors are retried 3 times with backoff, then *failed*; `invalid_output` and `model_refused` fail at once. A failed step leaves no partial output.
- [x] With AI off, steps are *skipped* with `ai_off` and nothing is sent to the provider.
- [x] The user can retry a failed or skipped step; only that step is reset.
- [x] The Discovery page shows the Summary in a panel marked "AI", the status wording and actions from UX spec §4, and refreshes the status every 5 s while something is running.
- [x] Settings has the AI on/off switch with its explanation, and the language for AI text (English or Français).
- [x] Tests: malformed output, schema failure, refusal, transient error retried then failed, manual retry, AI off; the Capture and Discovery survive every failure.

## Comments

**2026-12-04, implementation notes**

- **Steps are rows; jobs only point at them.** `processing_steps` holds one row per Discovery and step kind, with status, reason, retries and the next attempt time. Steps are created in the transaction that creates the Discovery: Library's `captureText` calls an `onDiscoveryCreated` hook that the app wires to Processing, so Library does not depend on Processing. After the commit, a pg-boss job "run step X" is sent. Running a step starts by claiming it (`pending` → `running`), so a job delivered twice does nothing the second time.
- **Lost jobs are recovered by a sweep** every two minutes. It re-queues pending steps that were due over a minute ago, for example when the send after capture failed, and sends running steps not heard from for 15 minutes (a worker crash) back to pending. Migration 0005 gives Discoveries captured earlier a pending Summary step, which the sweep picks up.
- **Retries are scheduled by Processing**, not by pg-boss's own retry option: a transient error (`provider_error`) puts the step back to pending, and a delayed job runs it again after 30 s, 2 min and 10 min, as AI spec §4 gives them. After the third retry the step fails. This keeps the exact delays and makes the behaviour testable with the fake clock. `invalid_output` and `model_refused` fail at once.
- **Gateway:** `runTask(deps, task, input, user)` takes the task definition (prompt, output schema, budget) rather than only its name, so its input and output are typed. Each task has a provider-safe `wireSchema` without length limits (Anthropic's structured output rejects them, per the research), and the full `schema` is checked in the gateway. With AI off it returns `ai_off` without contacting the provider and writes no usage row. Every call writes one `ai_usage` row: task, model, input and output tokens, estimated cost and outcome, never content. Quotas and the global cap are ticket 11.
- **Model configuration:** one `AI_MODEL` (`provider:model`) for every task, since all tasks use the same model in M1 (AI spec §1). Prices live in `src/lib/server/ai/models.ts`, from the research: Gemini 2.5 Flash-Lite at $0.10 / $0.40 and Haiku 5.5 at $0.10 / $0.50 per million tokens. The free tier is metered at the paid price so quotas behave as in the beta. A model with no price stops start-up.
- **AI SDK 7 adapter:** `generateText` with `Output.object`, `reasoning: "low"`, `maxRetries: 0`, and a 60 s timeout. Errors map as follows: `APICallError` and `RetryError` are transient; no-output, JSON-parse and type-validation errors are `invalid_output`; a `content-filter` finish is `model_refused`. This is tested with the SDK's `MockLanguageModelV4`.
- **`fake:echo`:** a stand-in model for local development without an API key. It writes a Summary marked "Development stand-in, not written by AI." and is refused unless the database is PGlite.
- **With PGlite, the web process runs the worker** (pg-boss via `fromPglite`), because a PGlite folder can't be shared between processes. With Postgres, the web process only sends jobs and `npm run worker` runs them.
- **UI:** the Summary appears in a tinted "AI" panel. Until then the Summary section shows the step status (UX spec §4: icon plus words; Retry; "Turn on in Settings" for `ai_off`). A Processing section at the bottom is open while anything is unfinished. The page reloads its data every 5 s while a step is waiting or running (`invalidate("app:processing")`). Settings has the AI switch with the UX spec's explanation, and the language for AI text.
- **Tests:** valid output and metering, the preferred language, the content block that can't be closed early, malformed output, schema failure, wrong shape, refusal, transient errors retried then failed, a retry that succeeds, AI off, manual retry of one step, a job delivered twice, a deleted Discovery, the sweep, isolation, and the adapter's error mapping. Vitest's hook timeout is raised to 30 s because every file starting PGlite in parallel occasionally needed more than 10 s.
- **Verified end to end** on the production build with `AI_MODEL=fake:echo` and curl: capture, "Waiting", then the Summary in the AI panel within a few seconds; Settings saved (AI off, French); AI off giving "Not processed / AI is turned off." with "Turn on in Settings" and Retry; turning AI back on and Retry completing the step; another user getting 404; and server logs with no user content. The 5 s polling runs in the browser and was not checked in a real browser. Not run against a real model: that needs an API key.
