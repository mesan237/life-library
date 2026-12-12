# 03: Adoption, time zone and the Experiment limit

Status: ready-for-agent
Blocked by: 02

Spec: [M2 spec](../spec.md) stories 11, 13–15, 17–20, 34 (setting only); "Adoption", "Time zone", "Experiments" (start); P33–P35, P40–P42, P50; spec decisions 3 and 5; [UX spec](../../../UX_SPEC.md) §7.5, §7.8, §7.10.

## What to build

A user adopts a queued Practice deliberately:

- an Action becomes open;
- a Habit starts an Experiment of 7 to 60 days, 21 by default, from the user's local today.

Adoption enforces the High block, the acknowledgments and the limit on active Experiments. Users get a time zone and a limit in Settings.

## Acceptance criteria

- [ ] User settings: time zone (IANA, empty until known), limit on active Experiments (1–10, default 3).
  - The browser's zone is stored once after sign-in, and never overwrites a manual choice.
  - UTC is used until the zone is known.
  - A helper turns `clock.now()` and the time zone into a local date.
- [ ] `experiment` table: start and end dates (end = start + length − 1), outcome, review note and reviewed at, with ownership pairs.
- [ ] `adoptPractice` checks the six conditions of the spec in one transaction. It locks the user's row so two parallel Adoptions can't both pass, and returns the typed reasons.
- [ ] Rules:
  - Active and review-due Experiments count toward the limit.
  - Established Habits and Actions never count.
  - Lowering the limit ends nothing.
- [ ] The Adoption page or dialog shows its parts in the UX order: block, limit, Elevated acknowledgment, Not-supported acknowledgment, length and dates. Every message uses the §7.8 wording.
- [ ] After Adoption, the title is read-only, with the UX note.
- [ ] The Settings page gains the time zone picker and the limit.
- [ ] Export and purge cover `experiment`.
- [ ] Tests:
  - each refusal;
  - the acknowledgments;
  - the length range;
  - the limit, including review due and a lowered limit;
  - two parallel Adoptions at limit − 1, of which exactly one passes;
  - local start dates in Toronto and Douala around midnight;
  - detection not overwriting a manual zone;
  - isolation.
- [ ] Playwright: adopt through the Elevated acknowledgment, and the High block.
