# 01: Practices and the Adoption Queue

Status: ready-for-agent
Blocked by: none

Spec: [M2 spec](../spec.md) stories 1–5, 10, 29 (title rule only), 42–44, 46, 52–53; "Modules", "Practices", "Data shape"; P29, P46; [UX spec](../../../UX_SPEC.md) §7.2–7.4, §7.9 (without suggestions).

## What to build

The new Practice module, plus its first screens. A user can:

- create a Habit or an Action, from a Discovery or on its own;
- give a Habit a schedule;
- edit it while it waits in the Adoption Queue;
- delete it;
- find it on a Practices page and on its Discovery.

No Adoption yet: every Practice stays `queued`.

## Acceptance criteria

- [ ] `practice` and `practice_schedule` tables:
  - The constraints from the spec: kind, state, title 1–120, why up to 1,000, at least one weekday.
  - Ownership pairs with the user id.
  - The Discovery link uses `on delete set null`.
- [ ] Schedules are stored as dated versions:
  - Editing a queued Habit's schedule replaces its single version.
  - A read operation returns the schedule in force on a given local date. Ticket 04 uses it.
- [ ] Public operations:
  - create, edit (queued only), delete with confirmation (cascades to future child rows);
  - list by section, and get one;
  - list the Practices of a Discovery.
- [ ] Library exposes the read the Practice module needs: a Discovery's Claims with their Risk levels and latest Verdicts. It goes through public operations, so Practice never reads another module's tables.
- [ ] Pages:
  - the Practices page, with its five sections (the empty sections show their empty state);
  - the Practice page;
  - the create/edit form;
  - the Practices section on the Discovery screen, with "Make this a Practice" pre-filling the link.
- [ ] Deleting a Discovery keeps its Practices: the link becomes null and the page shows "From a deleted Discovery".
- [ ] Export includes the new tables; the purge removes them; the table guard tests pass.
- [ ] Tests:
  - validation;
  - create from a Discovery and on its own;
  - edit and delete;
  - Discovery deletion;
  - isolation.
