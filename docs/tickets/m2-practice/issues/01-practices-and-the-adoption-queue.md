# 01: Practices and the Adoption Queue

Status: done (branch feat/01-practices)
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

- [x] `practice` and `practice_schedule` tables:
  - The constraints from the spec: kind, state, title 1–120, why up to 1,000, at least one weekday.
  - Ownership pairs with the user id.
  - The Discovery link uses `on delete set null`.
- [x] Schedules are stored as dated versions:
  - Editing a queued Habit's schedule replaces its single version.
  - A read operation returns the schedule in force on a given local date. Ticket 04 uses it.
- [x] Public operations:
  - create, edit (queued only), delete with confirmation (cascades to future child rows);
  - list by section, and get one;
  - list the Practices of a Discovery.
- [x] Library exposes the read the Practice module needs: a Discovery's Claims with their Risk levels and latest Verdicts. It goes through public operations, so Practice never reads another module's tables.
- [x] Pages:
  - the Practices page, with its five sections (the empty sections show their empty state);
  - the Practice page;
  - the create/edit form;
  - the Practices section on the Discovery screen, with "Make this a Practice" pre-filling the link.
- [x] Deleting a Discovery keeps its Practices: the link becomes null and the page shows "From a deleted Discovery".
- [x] Export includes the new tables; the purge removes them; the table guard tests pass.
- [x] Tests:
  - validation;
  - create from a Discovery and on its own;
  - edit and delete;
  - Discovery deletion;
  - isolation.

## Comments

**2026-12-12, implementation notes**

- **Tables** (migration 0015): `practices` and `practice_schedules`.
  - The Discovery link is a composite key (discovery, user). The migration is hand-edited to `ON DELETE SET NULL ("discovery_id")` (Postgres 15+), so deleting a Discovery clears only the link, never the user id.
  - A `made_from_discovery` flag tells "From a deleted Discovery" apart from a Practice written on its own. Both have a null link.
- **Schedules:**
  - Weekdays are stored as ISO numbers (1 = Monday) in an integer array. A check allows 1 to 7 distinct days.
  - A queued Habit has one version, valid from the UTC date it was created. Editing in the queue replaces it.
  - `scheduleOn(date)` returns the latest version valid on or before that date, falling back to the earliest one. Ticket 04 adds versions from the user's local today.
- **Module** `src/lib/server/practice/`:
  - `createPractice`, `editPractice` (queued only; `not_queued` otherwise), `deletePractice`, `getPractice`, `listPractices` (the five sections), `practicesOfDiscovery` and `scheduleOn`.
  - Titles are tidied (NFC, whitespace collapsed). Lengths are counted in code points, as Postgres counts them.
- **Library read:** Library gained only `ownsDiscovery`. Claims with Risk levels (`getDiscovery`) and latest Verdicts (Evaluation's `latestVerdicts`) were already public, so ticket 02 can use them as they are.
- **Pages:**
  - `/practices`, `/practices/new` (`?discovery=<id>` pre-fills the link) and `/practices/[id]` (with `?edit` while queued, and `?delete` to confirm).
  - A Practices section on the Discovery screen.
  - The days are hidden with CSS `:has()` when "Action" is chosen, with no JavaScript.
  - Fields use `defaultValue` and `defaultChecked`, so input made before hydration is kept. The hydration test now covers this form too.
- **Navigation:** until Today arrives (ticket 04), the Practices page is reached from the Discovery screen ("All Practices"). It has no navigation item of its own, as UX §7 intends.
- **Export and purge:** the export adds `practices`, each with its dated `schedules`. The table guard tests list both new tables, and `seedLibrary` now creates a Practice.
- **E2E:** there were only 10 invitation slots and all were used, so the scheme is now 20 slots per run, with 500 codes. `e2e/practices.spec.ts` uses slot 10.
- **Checks:**
  - 317 unit tests pass (10 new).
  - Playwright: 17 tests × 3 runs, 51 of 51 pass.
  - Typecheck and lint are clean.
  - `check:bundle` is 47.3 KB of 200 KB.
