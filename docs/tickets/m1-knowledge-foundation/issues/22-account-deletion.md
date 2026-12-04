# 22: Account deletion

Status: ready-for-agent
Blocked by: 21

Spec: [M1 spec](../spec.md) stories 73–75; P30; [UX spec](../../../UX_SPEC.md) §3.2, §3.11.

## What to build

A user can delete their account. They are offered an export first, confirm by typing DELETE, and are signed out. For 14 days they can cancel by signing in. After that, everything they own is permanently erased.

## Acceptance criteria

- [ ] Settings offers the export, then requires typing DELETE; the deletion is scheduled 14 days ahead and a confirmation email is sent.
- [ ] Signing in during the grace period shows the scheduled date with "Cancel deletion"; cancelling restores normal use.
- [ ] No AI processing runs for an account scheduled for deletion.
- [ ] A scheduled job permanently deletes the user and every record they own after the grace period.
- [ ] Tests drive the grace period with the Clock fake and check that nothing of the user remains while other users are untouched.
