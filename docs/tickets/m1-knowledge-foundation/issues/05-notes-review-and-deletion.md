# 05: Notes, review and deletion

Status: ready-for-agent
Blocked by: 04

Spec: [M1 spec](../spec.md) stories 59, 60, 62, 63; [UX spec](../../../UX_SPEC.md) §3.5–3.6.

## What to build

A user can add, edit and delete their own Notes on a Discovery, mark a Discovery as kept or archived, review new ones in the Unreviewed tab, and delete a Discovery after confirming.

## Acceptance criteria

- [ ] Notes can be added, edited and deleted; they are shown newest first and are always visually distinct from AI text.
- [ ] Review status is unreviewed by default and can be set to kept or archived, and back, from the Discovery page and the Library row menu.
- [ ] The Library has Unreviewed, Kept, Archived and All tabs; Unreviewed is the default when it is not empty.
- [ ] Deleting a Discovery asks for confirmation, then removes it with its Notes (and later its Claims, Evaluations, Evidence and Tag links); the Capture and any Source remain.
- [ ] Review status and processing status are independent (P16).
- [ ] Tests cover each operation, the deletion rules, and that user B cannot change or delete user A's Notes or Discoveries.
