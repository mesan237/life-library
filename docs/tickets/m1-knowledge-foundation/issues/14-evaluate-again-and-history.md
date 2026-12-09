# 14: Evaluate again and history

Status: ready-for-agent
Blocked by: 12

Spec: [M1 spec](../spec.md) stories 53, 54; P23; [UX spec](../../../UX_SPEC.md) §3.7.

## What to build

A user can ask for a fresh Evaluation of a Claim. The new one is shown by default, and earlier Evaluations stay available as a dated list.

## Acceptance criteria

- [x] "Evaluate again" queues a new Evaluation; it uses quota and respects AI off.
- [x] Evaluations are append-only: a new or failed Evaluation never changes or hides earlier ones.
- [x] The latest completed Evaluation is shown by default; "Earlier Evaluations" lists the others with Verdict and date, each expandable.
- [x] Tests cover appending, a failed re-evaluation leaving the previous Verdict shown, and isolation.

## Comments

**2026-12-09, implementation notes**

- **Evaluate again** (`evaluateAgain` in Processing): checks the Claim is the user's, refuses with `ai_off` when AI is off (so nothing is queued only to be skipped), and refuses with `in_progress` while the Claim's newest Evaluation is waiting or running. Otherwise it appends a new pending Evaluation (`requestEvaluation`) and queues it. Quota applies through the gateway like any Evaluation: over budget, the new attempt is skipped with `quota_reached`.
- **Append-only:** a re-evaluation only ever adds a row. Retrying a failed or skipped attempt resets that attempt itself; it never touches earlier ones.
- **What the Claim screen shows** (`getEvaluationHistory`):
  - `shown`: the latest *completed* Evaluation, shown by default;
  - `current`: the newest attempt when it has not completed, shown above as "Evaluating again: Waiting / Working… / Couldn't finish" with its reason and Retry, plus "Until it finishes, the earlier Evaluation is shown below.";
  - `earlier`: every other Evaluation, newest first, under "Earlier Evaluations", each a `<details>` with its Verdict (or status) and date, opening to its explanation and Evidence.
  - A failed re-evaluation therefore never hides the previous Verdict. Once a later attempt completes, the failed one moves into the history.
- **"Evaluate again"** is offered when the Claim has a completed Evaluation and nothing is in progress, with "Searches the research again. Uses part of your monthly AI budget."
- **Discovery page:** each Claim shows its latest completed Verdict (`latestVerdicts`), falling back to the newest attempt's status only when it has none. The Processing "Evaluations" line still follows the newest attempt.
- **Tests:** appending and history order, a failed re-evaluation leaving the previous Verdict shown and then moving into the history, refusal while in progress and when AI is off, a re-evaluation skipped over budget with the previous Verdict kept, and isolation.
- **Verified end to end** on the production build with `fake:echo` and live evidence APIs: "Evaluate again" kept the earlier Verdict shown while running, a second request was refused ("already being evaluated"), the earlier Evaluation then appeared under "Earlier Evaluations", and another user got 404 when trying to re-evaluate the Claim. Not checked in a real browser.
