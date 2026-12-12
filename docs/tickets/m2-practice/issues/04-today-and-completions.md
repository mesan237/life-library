# 04: Today and Completions

Status: done
Blocked by: 03

Spec: [M2 spec](../spec.md) stories 30–33, 35–37; "Completions", "Today", "Performance"; P36, P43–P46; spec decisions 4 and 7; [UX spec](../../../UX_SPEC.md) §7.1, navigation.

## What to build

A Today screen, reached from a fifth navigation item. It lists:

- the Experiments due for review;
- the Habits scheduled that day, which the user ticks off;
- the open Actions;
- the size of the Adoption Queue.

It works for today and the two previous days. A Habit's schedule can change at any time, from today on.

## Acceptance criteria

- [x] `completion` table: practice and local date, unique per practice and date, with ownership pairs.
- [x] Mark and unmark a Habit for local today, day −1 or day −2. Refused:
  - on day −3;
  - on a day outside the schedule as it stood that day;
  - while the Habit is queued or inactive.
- [x] Marking an Action done makes it `done`. Undoing it reopens it.
- [x] Changing an adopted Habit's schedule adds a version valid from local today, so past days keep their schedule.
- [x] Today page:
  - day switch;
  - reviews due first;
  - Habits, ungrouped for now (ticket 06 adds Routines);
  - open Actions;
  - an "Adoption Queue (N)" link;
  - both empty states.

  Checkboxes are at least 44 × 44 px. Marking is a plain form post that works before the JavaScript loads.
- [x] Navigation gains "Today". The bundle check passes.
- [x] Export and purge cover `completion`.
- [x] Tests:
  - the three-day window;
  - scheduled and unscheduled days;
  - schedule versions;
  - one Completion per date;
  - dates around midnight in Toronto and Douala, and across a daylight-saving change;
  - Actions;
  - isolation.
- [x] Playwright: mark a Habit done before and after hydration, and Today at phone width.

## Comments

Implemented on `feat/04-today-and-completions`.

- **Table:** `completions` (plural, like the other tables), migration `0018_completions`. Unique on (practice, local date), composite foreign key to `practices` with cascade, index on (user, local date).
- **Module:** `practice/completion.ts` has `setHabitDone`, `setActionDone`, `changeSchedule`, `localToday` and `COMPLETION_DAYS = 3`. `practice/today.ts` has `todayView`. `practice/schedule.ts` holds the schedule-version helpers that `scheduleOn` now uses too.
- **Schedule change:** removes any version that starts on local today or later, then adds one valid from local today, unless the schedule in force is already the same. Two changes on one day leave one version for that day.
- **Additions beyond the criteria (told to the user):**
  - A Habit can't be marked on a day before its latest Adoption (`before_start`), and Today doesn't list it on those days.
  - Today also lists the Actions marked done on the day shown, ticked, so a mistaken tick can be undone there. Actions done on other days leave Today.
  - The Practice page has "Mark done" / "Reopen" for an adopted Action and "Change schedule" for an adopted Habit (UX §7.4).
  - "Review it" opens the Practice page until ticket 05 adds the review page.
- **Ticks** are `<button role="checkbox" aria-checked>` in a form per row, so they submit without JavaScript and read as checkboxes. `use:enhance` takes over after hydration. The box is 44 × 44 px.
- **Navigation** has five items. The bottom bar items share the width and use a slightly smaller font so they fit 360 px.
- **Export** has a top-level `completions` list. The purge guard lists the table. `seedLibrary` marks its Habit done.
- **Tests:** `completion.test.ts` (12). E2E `e2e/today.spec.ts` (slot 13) at 360 × 740: a tick with scripts blocked, then after hydration, an Action, no sideways scroll, the yesterday empty state.
