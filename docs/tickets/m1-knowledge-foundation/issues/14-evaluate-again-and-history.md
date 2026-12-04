# 14: Evaluate again and history

Status: ready-for-agent
Blocked by: 12

Spec: [M1 spec](../spec.md) stories 53, 54; P23; [UX spec](../../../UX_SPEC.md) §3.7.

## What to build

A user can ask for a fresh Evaluation of a Claim. The new one is shown by default, and earlier Evaluations stay available as a dated list.

## Acceptance criteria

- [ ] "Evaluate again" queues a new Evaluation; it uses quota and respects AI off.
- [ ] Evaluations are append-only: a new or failed Evaluation never changes or hides earlier ones.
- [ ] The latest completed Evaluation is shown by default; "Earlier Evaluations" lists the others with Verdict and date, each expandable.
- [ ] Tests cover appending, a failed re-evaluation leaving the previous Verdict shown, and isolation.
