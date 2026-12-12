# 04: Today and Completions

Status: ready-for-agent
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

- [ ] `completion` table: practice and local date, unique per practice and date, with ownership pairs.
- [ ] Mark and unmark a Habit for local today, day −1 or day −2. Refused:
  - on day −3;
  - on a day outside the schedule as it stood that day;
  - while the Habit is queued or inactive.
- [ ] Marking an Action done makes it `done`. Undoing it reopens it.
- [ ] Changing an adopted Habit's schedule adds a version valid from local today, so past days keep their schedule.
- [ ] Today page:
  - day switch;
  - reviews due first;
  - Habits, ungrouped for now (ticket 06 adds Routines);
  - open Actions;
  - an "Adoption Queue (N)" link;
  - both empty states.

  Checkboxes are at least 44 × 44 px. Marking is a plain form post that works before the JavaScript loads.
- [ ] Navigation gains "Today". The bundle check passes.
- [ ] Export and purge cover `completion`.
- [ ] Tests:
  - the three-day window;
  - scheduled and unscheduled days;
  - schedule versions;
  - one Completion per date;
  - dates around midnight in Toronto and Douala, and across a daylight-saving change;
  - Actions;
  - isolation.
- [ ] Playwright: mark a Habit done before and after hydration, and Today at phone width.
