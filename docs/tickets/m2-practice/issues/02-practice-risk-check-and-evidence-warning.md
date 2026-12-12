# 02: Practice risk check and evidence warning

Status: done (branch feat/02-practice-risk-check)
Blocked by: 01

Spec: [M2 spec](../spec.md) stories 12, 16, 45, 54–55; "Practices" (Risk level, evidence warning), "Practice risk check"; P27, P41, P42, P48; [AI spec](../../../AI_SPEC.md) §3.9; [UX spec](../../../UX_SPEC.md) §7.4, §7.8.

## What to build

Each Practice has a current Risk level and evidence warning, which its page shows.

- **Risk level:** the higher of its Discovery's Claims and an AI check of its own wording.
- **Evidence warning:** shown when the latest Verdict of any of the Discovery's Claims is *Not supported*.

## Acceptance criteria

- [x] The worker runs the `assess_practice_risk` job. It's queued on create and on every title change, and it follows the M1 step rules:
  - skipped with a reason when AI is off or the quota is used up;
  - pending while the global cap is reached;
  - transient errors are retried;
  - invalid output fails without a retry.
- [x] Only the result for the current title is kept. An older check never overwrites a newer title's result.
- [x] A Practice's Risk level is computed when it's read, never stored as a snapshot:
  - the highest of the Claims and the completed wording check;
  - "not checked" whenever the check isn't completed.
- [x] The evidence warning follows the latest Evaluation of each Claim. An older *Not supported* that a newer Verdict replaced doesn't count.
- [x] The Practice page and the Practices list show:
  - the Risk badge and message;
  - the evidence warning;
  - "Checking risk…" while the check runs;
  - the "couldn't check" message, with Retry when the check failed.

  The page refreshes while the check runs.
- [x] Logs carry only ids, statuses and reasons.
- [x] Tests:
  - highest-wins;
  - pending, skipped and failed checks;
  - AI off;
  - a newer title replacing an older check;
  - re-extraction changing the level shown;
  - the latest-Verdict rule;
  - isolation.

## Comments

**2026-12-12, implementation notes**

- **Storage** (migration 0016): the check lives in `risk_check_*` columns on `practices`: status, reason, level, retries, next attempt, prompt version and updated-at. It runs like an M1 step: claimed with an update, and failures go through `afterFailure`, so it gets the same retries, skips and global-cap pause.
- **Task** `assess_practice_risk` (`ai/tasks/assess-practice-risk.ts`):
  - It uses the §3.7 rubric. `risk_uncertain` raises the level by one through `storedRiskLevel`, as for Claims.
  - Title and why go in delimited blocks.
  - The `fake:echo` provider calls "medication" High and "supplement" Elevated, as it does for Claims.
- **Superseding:**
  - The result, and any failure, is saved only while the check is still `running` and the Practice's title, why and kind are still the ones sent.
  - An edit puts the check back to pending and sends a new job, so an older answer is dropped.
  - Tested by editing the Practice while the model is answering.
- **Deviation:** an edit to the *why* or the *kind* also runs the check again, not only a title change, because the why is sent to the model. Without this, rewording the why to something risky would keep an old Low. A schedule-only edit doesn't run the check, and nothing runs it after Adoption, because the title is fixed then (P46).
- **Jobs:** the check uses the processing queue's new `risk_check` job kind (`{ practiceId }`). The sweep recovers lost or stuck checks. `createPractice` and `editPractice` queue the job when given a queue.
- **Risk read:** `risksOf(db, userId, practices)` returns `level`, `checked`, `adoptionLevel` (at least Elevated while unchecked, P41) and `notSupported`.
  - It's computed on each read, from Library's new batch read `claimRisksOf` and Evaluation's `latestVerdicts`. Nothing is stored, so it follows re-extraction and new Evaluations.
  - Ticket 03 uses `adoptionLevel` and `notSupported`.
- **Pages:**
  - The Practice page shows:
    - the High panel (§5.2), or the Elevated badge and message;
    - "Checking risk…", refreshing every 5 s;
    - the global-cap reason while paused;
    - the "couldn't check" message with its reason, a Retry button and, for AI off, "Turn on in Settings";
    - the Not-supported warning.
  - Retry is offered for skipped checks too, not only failed ones, as M1 does for steps. Otherwise there would be no way to run a check after turning AI back on.
  - Practices list rows show Elevated and High badges.
- **Export:** each Practice now includes its risk check status and level.
- **E2E:** `e2e/practice-risk.spec.ts` (slot 11) waits up to 30 s for the background check, like the other tests of background work. Under three parallel runs, the 4-job queue is busy with other tests' work.
- **Checks:**
  - 328 unit tests pass (11 new).
  - Playwright: 18 tests × 3 runs, 54 of 54 pass, twice.
  - Typecheck and lint are clean.
  - `check:bundle` is 47.4 KB of 200 KB.
