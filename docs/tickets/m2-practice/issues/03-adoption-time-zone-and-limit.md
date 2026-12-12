# 03: Adoption, time zone and the Experiment limit

Status: done (branch feat/03-adoption)
Blocked by: 02

Spec: [M2 spec](../spec.md) stories 11, 13–15, 17–20, 34 (setting only); "Adoption", "Time zone", "Experiments" (start); P33–P35, P40–P42, P50; spec decisions 3 and 5; [UX spec](../../../UX_SPEC.md) §7.5, §7.8, §7.10.

## What to build

A user adopts a queued Practice deliberately:

- an Action becomes open;
- a Habit starts an Experiment of 7 to 60 days, 21 by default, from the user's local today.

Adoption enforces the High block, the acknowledgments and the limit on active Experiments. Users get a time zone and a limit in Settings.

## Acceptance criteria

- [x] User settings: time zone (IANA, empty until known), limit on active Experiments (1–10, default 3).
  - The browser's zone is stored once after sign-in, and never overwrites a manual choice.
  - UTC is used until the zone is known.
  - A helper turns `clock.now()` and the time zone into a local date.
- [x] `experiment` table: start and end dates (end = start + length − 1), outcome, review note and reviewed at, with ownership pairs.
- [x] `adoptPractice` checks the six conditions of the spec in one transaction. It locks the user's row so two parallel Adoptions can't both pass, and returns the typed reasons.
- [x] Rules:
  - Active and review-due Experiments count toward the limit.
  - Established Habits and Actions never count.
  - Lowering the limit ends nothing.
- [x] The Adoption page or dialog shows its parts in the UX order: block, limit, Elevated acknowledgment, Not-supported acknowledgment, length and dates. Every message uses the §7.8 wording.
- [x] After Adoption, the title is read-only, with the UX note.
- [x] The Settings page gains the time zone picker and the limit.
- [x] Export and purge cover `experiment`.
- [x] Tests:
  - each refusal;
  - the acknowledgments;
  - the length range;
  - the limit, including review due and a lowered limit;
  - two parallel Adoptions at limit − 1, of which exactly one passes;
  - local start dates in Toronto and Douala around midnight;
  - detection not overwriting a manual zone;
  - isolation.
- [x] Playwright: adopt through the Elevated acknowledgment, and the High block.

## Comments

**2026-12-12, implementation notes**

- **Settings** (migration 0017, on `users`, owned by Account in `account/practice-settings.ts`):
  - Columns: `time_zone` (null until known), `time_zone_chosen`, and `experiment_limit` (1–10, default 3, with a check).
  - Operations: `getPracticeSettings`, `lockPracticeSettings` (`FOR UPDATE`), `detectTimeZone` and `updatePracticeSettings`.
- **Detection:**
  - The app layout sends `Intl…timeZone` to `POST /api/time-zone` once per device and account, remembered in localStorage.
  - The server stores it only while the account has no zone and none was chosen.
  - This avoids an extra query on every page, at the cost of one tiny call per new device.
- **Local dates:** `src/lib/server/local-date.ts` provides `localDate(now, zone)` (via `Intl`), `addDays`, `daysBetween`, `isoWeekday`, `isTimeZone` and `TIME_ZONES` (UTC plus the IANA list). Tests cover Toronto and Douala around midnight, and Toronto's March 2026 daylight-saving change.
- **Experiments table:**
  - Columns: start and end dates, outcome, review note and reviewed-at.
  - Checks: length 7–60 (end − start between 6 and 59); outcome and reviewed-at set together.
  - A partial unique index allows one unreviewed Experiment per Practice.
  - "Active or review due" means unreviewed; that is what the limit counts.
- **`adoptPractice`** works in one transaction:
  - It locks the user row (Account's `lockPracticeSettings`), then the Practice.
  - It checks: queued, then not High (`adoptionLevel` from `risksOf`), then the acknowledgments, then for a Habit the limit and the length.
  - `acknowledgment_required` carries `missing: ["elevated" | "not_supported"]`.
  - A Habit gets an Experiment from the user's local today; an Action becomes `open`.
  - The test of two Adoptions at once runs on PGlite, which runs transactions one at a time anyway. The row lock is what protects real Postgres.
- **Pages:**
  - `/practices/[id]/adopt`, in the UX §7.5 order:
    - the High block, with no button;
    - the limit message (with the number of Experiments actually running), links to them and to Settings;
    - the Elevated message (noting when the risk wasn't checked) with a required "I understand";
    - the Not-supported warning with a required "I understand";
    - the length (default 21) with its dates.
  - The Practice page gains an Adopt button, "Experiment started." / "Action adopted.", and the Experiment's dates.
  - Settings gains a Practices section (time zone and limit).
  - `CalendarDate` shows a local date string without shifting the day.
- **Queue priority (fixes a real problem found by the e2e tests):**
  - Risk-check jobs could wait behind slow Evaluations, which search the research databases, and stay on "Checking risk…" for over 30 s.
  - Risk checks are now sent with pg-boss priority 10, and the worker has one extra slot that only takes priority ≥ 10 jobs.
  - Total concurrency goes from 4 to 5 in each process that runs the worker (the web in development and e2e, the worker in production).
- **Export and purge:** the export adds `experiments` and the two settings. Both guard tests list `experiments`, and `seedLibrary` now adopts its Practice.
- **E2E:** `e2e/adoption.spec.ts` (slot 12, browser zone Africa/Douala) covers detection, adopting through the Elevated acknowledgment (the form won't send without it), and the High block.
- **Checks:**
  - 344 unit tests pass (16 new).
  - Playwright: 19 tests × 3 runs, 57 of 57 pass, twice.
  - Typecheck and lint are clean.
  - `check:bundle` is 47.7 KB of 200 KB.
