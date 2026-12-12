# 05: Experiment progress and review

Status: done
Blocked by: 04

Spec: [M2 spec](../spec.md) stories 21–29; "Experiments"; P37–P39, P46–P48; spec decisions 5 and 6; [UX spec](../../../UX_SPEC.md) §7.4, §7.6.

## What to build

The user sees how an Experiment is going. When it ends, or earlier if they choose, they review it: keep the Habit, adjust it and try again, or drop it. They can also stop an Established Habit, and put an inactive one back in the queue.

## Acceptance criteria

- [x] Progress: "Day N of L" and "done on D of S scheduled days", computed as in the spec, using the schedule versions.
- [x] Review due is derived from the user's local date: it starts on the end date. No job sets it.
- [x] Review operations: integrate, adjust and drop, with an optional note of up to 1,000 characters, either on or after the end date, or early with "Review now".
- [x] Adjust:
  - The user can change the schedule, the title and the length.
  - A title change queues the risk check. The new Experiment starts only once the Practice isn't High.
  - It replaces the reviewed Experiment without rechecking the limit.
- [x] An Established Habit can be stopped (it becomes inactive). An inactive Habit can go back to `queued`, and adopting it again runs every check.
- [x] Pages:
  - the review page, with its dates, counts, the user's why, a note and the three choices;
  - the review-due prompt on Today;
  - the progress and actions on the Practice page.
- [x] The test server can set the fake clock, so Playwright can reach an Experiment's end.
- [x] Tests (fake clock):
  - progress counts only scheduled days;
  - review due on the last day;
  - each outcome;
  - adjust with and without a title change, including High after the change;
  - review now;
  - stop;
  - back to the queue and adopt again;
  - isolation.
- [x] Playwright: review an Experiment at its end.

## Comments

Implemented on `feat/05-experiment-review`.

- **Module:** `practice/review.ts` has `experimentProgress`, `recentRecord` (the Established record over the last 30 scheduled days, UX §7.4), `reviewExperiment`, `stopHabit` and `requeuePractice`. The input checks moved to `practice/input.ts` so review can reuse them. `scheduleFrom` (in `completion.ts`) is shared by "Change schedule", adjust and the queue's edit.
- **Review now** is the same operation before the end date. The end date stays as planned, and `reviewed_at` records when the review happened.
- **Adjust with a new title (gap in the spec, told to the user):**
  - The new Experiment is created at once, so the limit slot stays reserved, but with `waiting_for_risk_check`. Migration `0019_adjusted_experiment_wait`.
  - While it waits, the Habit isn't on Today, can't be marked (`waiting_for_risk_check`), and can't be reviewed.
  - When the check ends, `startWaitingExperiment` (in `risk.ts`) runs:
    - Not High: the Experiment starts that local day, with the length chosen.
    - High: the waiting Experiment is removed and the Habit becomes inactive.
    - Failed or skipped: the check ended without a level, which doesn't block, so the Experiment starts.
- **The days of one Adoption carry across adjustments.** `adoptionStart` follows the Experiments it replaced, so after an adjust the previous days can still be marked. A new Adoption after a drop or stop starts fresh.
- **Editing a Habit back in the queue** keeps the schedule of its past days, because it was adopted before. A Practice that was never adopted still has its schedule replaced. New schedule versions now use the user's local date instead of the UTC date.
- **Test clock:**
  - With `TEST_CLOCK=1` (set only by `e2e/serve.ts`), `POST /api/test/clock {days}` moves the signed-in user's clock forward for Practices only. `getApp().clockFor(userId)` applies it.
  - Other users, sessions and the worker keep real time, so tests running in parallel aren't affected.
  - Without the variable, the endpoint returns 404.
- **Pages:**
  - Review page `/practices/[id]/review`. The adjust fields appear with CSS `:has()` once "Adjust and try again" is chosen.
  - The Practice page shows progress, Review now / Review it, the record, Stop this Habit and Put back in the Adoption Queue.
  - Today's "Review it" opens the review page.
- **Export:** each Experiment now includes `waitingForRiskCheck`.
- **Tests:** `review.test.ts` (14). E2E `e2e/review.spec.ts` (slot 14): adopt for 7 days, tick, move the clock 6 days, review from Today and keep it, then stop the Habit and put it back in the queue.
