# 21: Data export

Status: ready-for-agent
Blocked by: 12, 15

Spec: [M1 spec](../spec.md) story 72; P10; [UX spec](../../../UX_SPEC.md) §3.11.

## What to build

From Settings, a user downloads one JSON file containing everything they own, so they can keep it or leave.

## Acceptance criteria

- [ ] The export contains every record the user owns: settings, Captures, Sources, Discoveries, Categories, Tags, Notes, Claims, Evaluations, Evidence, processing statuses and AI usage totals.
- [ ] It contains no other user's data and no secrets (password hashes, session tokens).
- [ ] The file has a format version and export date.
- [ ] Tests check completeness against a seeded library and isolation from a second user.
