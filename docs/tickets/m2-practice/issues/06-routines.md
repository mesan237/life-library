# 06: Routines

Status: ready-for-agent
Blocked by: 04

Spec: [M2 spec](../spec.md) stories 38–41; "Routines"; spec decision 1; [UX spec](../../../UX_SPEC.md) §7.1, §7.7.

## What to build

A user groups Habits into named, ordered Routines. Today shows each Routine's Habits together and in order, and each Habit keeps its own schedule.

## Acceptance criteria

- [ ] `routine` table: name 1–60, position, ownership.
- [ ] A Habit's Routine and its position in it are stored on the Practice. A Habit is in at most one Routine.
- [ ] Operations:
  - create, rename and delete a Routine (deleting it keeps its Habits);
  - reorder Routines;
  - put a Habit in a Routine or take it out;
  - reorder a Routine's Habits.
- [ ] Routines page with up and down buttons (no dragging), and a Routine picker on the Practice page.
- [ ] Today groups Habits under their Routines in order, then "Other Habits". It lists only the Habits that are scheduled that day and active.
- [ ] Export and purge cover `routine`.
- [ ] Tests:
  - ordering;
  - at most one Routine per Habit;
  - delete keeps Habits;
  - Today grouping with mixed schedules;
  - isolation.
