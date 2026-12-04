# 18: Search

Status: ready-for-agent
Blocked by: 06, 07, 12

Spec: [M1 spec](../spec.md) stories 68–71; "Search"; P25; [UX spec](../../../UX_SPEC.md) §3.9.

## What to build

A user searches their library by keyword in French or English, accents ignored, across Capture text, Claims, Summaries, Notes, Tags and Source names, and narrows results with filters for Category, Tag, Source, Verdict and review status.

## Acceptance criteria

- [ ] Each Discovery has a search document built in its language's dictionary with `unaccent`, kept up to date when any part changes.
- [ ] Queries match under both English and French dictionaries with accents removed ("evenement" finds "événement"; "dormir" finds "dort").
- [ ] Filters combine with keywords and each other; the Verdict filter uses the latest Evaluation of any Claim.
- [ ] Filters show as removable chips; matching words are highlighted; the empty state matches the UX spec.
- [ ] Results are limited to the acting user, always.
- [ ] Tests: stemming in both languages, accents, combined filters, isolation.
