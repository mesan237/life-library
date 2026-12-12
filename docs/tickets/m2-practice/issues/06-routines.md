# 06: Routines

Status: done
Blocked by: 04

Spec: [M2 spec](../spec.md) stories 38–41; "Routines"; spec decision 1; [UX spec](../../../UX_SPEC.md) §7.1, §7.7.

## What to build

A user groups Habits into named, ordered Routines. Today shows each Routine's Habits together and in order, and each Habit keeps its own schedule.

## Acceptance criteria

- [x] `routine` table: name 1–60, position, ownership.
- [x] A Habit's Routine and its position in it are stored on the Practice. A Habit is in at most one Routine.
- [x] Operations:
  - create, rename and delete a Routine (deleting it keeps its Habits);
  - reorder Routines;
  - put a Habit in a Routine or take it out;
  - reorder a Routine's Habits.
- [x] Routines page with up and down buttons (no dragging), and a Routine picker on the Practice page.
- [x] Today groups Habits under their Routines in order, then "Other Habits". It lists only the Habits that are scheduled that day and active.
- [x] Export and purge cover `routine`.
- [x] Tests:
  - ordering;
  - at most one Routine per Habit;
  - delete keeps Habits;
  - Today grouping with mixed schedules;
  - isolation.

## Comments

Implemented on `feat/06-routines`.

- **Schema:** table `routines` (name 1–60, position), migration `0020_routines`. `practices` gains `routine_id` and `routine_position`.
  - The composite foreign key is hand-edited to `ON DELETE SET NULL ("routine_id")`, so deleting a Routine keeps its Habits and their `user_id`.
  - A check allows a Routine only on a Habit. Editing a queued Habit into an Action takes it out of its Routine.
- **Module:** `practice/routine.ts` has `listRoutines`, `createRoutine`, `renameRoutine`, `deleteRoutine`, `moveRoutine`, `setRoutine` (puts a Habit at the end of a Routine, or takes it out; a Habit is in one Routine at most because the link is a single column) and `moveInRoutine`. Changes to the order lock the user's row. A move renumbers the whole list, so ties can't stall it.
- **Today:** each Habit carries `routine`. Habits come in Routine order, then their order within the Routine, then the ungrouped ones. The page shows each Routine's name as a heading and "Other Habits" last; with no Routines, the list has no headings.
- **Pages:**
  - `/routines`: rename, ↑ / ↓ buttons, delete with confirmation ("Its Habits stay."), add. Its Habits are listed with ↑ / ↓ too.
  - A "Routines" link on the Practices page.
  - A Routine picker on the Practice page of a Habit in an Experiment or Established, with a link to create a Routine when there is none.
- **Export:** a `routines` list, plus `routineId` and `routinePosition` on each Practice. The purge guard lists the table. `seedLibrary` puts its Habit in a Routine.
- **Tests:** `routine.test.ts` (6). E2E `e2e/routines.spec.ts` (slot 15): group, reorder both levels, rename, delete, and check Today's order each time.
