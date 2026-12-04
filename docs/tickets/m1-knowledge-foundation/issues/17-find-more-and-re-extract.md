# 17: Find more and re-extract

Status: ready-for-agent
Blocked by: 15

Spec: [M1 spec](../spec.md) stories 25, 27; P18, P19; [UX spec](../../../UX_SPEC.md) §3.8.

## What to build

On a Source, a user can choose "Find more" to get further Discoveries the first run left out, or "Re-extract" to process the Source again deliberately. Both use quota and keep existing Discoveries.

## Acceptance criteria

- [ ] "Find more" is available once an extraction run completed; it sends the existing Discoveries so the model skips them, and drops exact repeats.
- [ ] "Re-extract" asks for confirmation that it uses quota and keeps existing Discoveries, then fetches the content again and runs a new extraction.
- [ ] Each run is recorded with its own status; the Source shows the latest.
- [ ] Tests cover both actions and that existing Discoveries are never removed.
