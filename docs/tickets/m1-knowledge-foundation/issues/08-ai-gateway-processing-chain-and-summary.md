# 08: AI gateway, processing chain and Summary

Status: ready-for-agent
Blocked by: 04

Spec: [M1 spec](../spec.md) stories 8–10, 37–40, 43, 44; "Processing steps and statuses"; [AI spec](../../../AI_SPEC.md) §1, §2, §3.4, §4; [UX spec](../../../UX_SPEC.md) §3.6, §3.11, §4.

## What to build

After a manual Capture, the worker processes the Discovery and the user sees a short Summary in the AI panel. While it runs, the page shows its status. If it fails or is skipped, the user sees why and can retry that step alone. The user can turn AI off and choose the language of AI text in Settings.

This ticket builds the machinery every later AI step uses: the AI gateway, the model-provider port and its scripted fake, metering, the per-step status model, automatic retries and reason codes.

## Acceptance criteria

- [ ] The AI gateway runs a named task with input and a Zod schema, picks provider and model from configuration, validates output, writes one usage row per call (tokens and estimated cost, never content), and returns typed reasons instead of throwing.
- [ ] Model-provider port: Vercel AI SDK adapter plus a scripted fake.
- [ ] Each Discovery has processing steps with status and reason; its processing status is derived as the spec describes.
- [ ] Capturing queues processing through pg-boss; the worker runs the Summary step (per AI spec §3.4) and saves the result in the same transaction that completes the step.
- [ ] Transient errors are retried 3 times with backoff, then *failed*; `invalid_output` and `model_refused` fail at once. A failed step leaves no partial output.
- [ ] With AI off, steps are *skipped* with `ai_off` and nothing is sent to the provider.
- [ ] The user can retry a failed or skipped step; only that step is reset.
- [ ] The Discovery page shows the Summary in a panel marked "AI", the status wording and actions from UX spec §4, and refreshes the status every 5 s while something is running.
- [ ] Settings has the AI on/off switch with its explanation, and the language for AI text (English or Français).
- [ ] Tests: malformed output, schema failure, refusal, transient error retried then failed, manual retry, AI off; the Capture and Discovery survive every failure.
