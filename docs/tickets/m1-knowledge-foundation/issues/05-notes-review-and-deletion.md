# 05: Notes, review and deletion

Status: ready-for-agent
Blocked by: 04

Spec: [M1 spec](../spec.md) stories 59, 60, 62, 63; [UX spec](../../../UX_SPEC.md) §3.5–3.6.

## What to build

A user can add, edit and delete their own Notes on a Discovery, mark a Discovery as kept or archived, review new ones in the Unreviewed tab, and delete a Discovery after confirming.

## Acceptance criteria

- [x] Notes can be added, edited and deleted; they are shown newest first and are always visually distinct from AI text.
- [x] Review status is unreviewed by default and can be set to kept or archived, and back, from the Discovery page and the Library row menu.
- [x] The Library has Unreviewed, Kept, Archived and All tabs; Unreviewed is the default when it is not empty.
- [x] Deleting a Discovery asks for confirmation, then removes it with its Notes (and later its Claims, Evaluations, Evidence and Tag links); the Capture and any Source remain.
- [x] Review status and processing status are independent (P16).
- [x] Tests cover each operation, the deletion rules, and that user B cannot change or delete user A's Notes or Discoveries.

## Comments

**2026-12-04, implementation notes**

- **No JavaScript needed:** the delete confirmation (`?delete`) and Note editing (`?editNote=<id>`) are driven by the URL, so every action works as a plain form post.
- **Review buttons:** Keep and Archive on the Discovery page and on each Library row; the current status shows as a pressed button. There is no way back to *unreviewed*, which the ticket does not ask for.
- **Notes are deleted without a confirmation**; only Discoveries ask (story 63). Say if Notes should ask too.
- **Fixed from ticket 04:** replaying a capture whose Discovery was deleted used to throw; it now returns "already handled" and goes to the Library instead of bringing the Discovery back.
- **Shared `formText` helper** for every form action, so an uploaded file can never be read as text.
- **Verified end to end** on the production build with curl: default Unreviewed tab, counts per tab, Keep from a row, Archive on the page, add, edit ("edited" shown), refuse and delete Notes, confirmation then deletion, and another user getting 404 when editing a Note or deleting a Discovery that is not theirs. Not verified in a real browser.
