# 22: Account deletion

Status: ready-for-agent
Blocked by: 21

Spec: [M1 spec](../spec.md) stories 73–75; P30; [UX spec](../../../UX_SPEC.md) §3.2, §3.11.

## What to build

A user can delete their account. They are offered an export first, confirm by typing DELETE, and are signed out. For 14 days they can cancel by signing in. After that, everything they own is permanently erased.

## Acceptance criteria

- [x] Settings offers the export, then requires typing DELETE; the deletion is scheduled 14 days ahead and a confirmation email is sent. *(The email is composed and handed to the Mailer, but not delivered until ticket 03 connects Resend: see Comments.)*
- [x] Signing in during the grace period shows the scheduled date with "Cancel deletion"; cancelling restores normal use.
- [x] No AI processing runs for an account scheduled for deletion.
- [x] A scheduled job permanently deletes the user and every record they own after the grace period.
- [x] Tests drive the grace period with the Clock fake and check that nothing of the user remains while other users are untouched.

## Comments

**2026-12-11, decisions confirmed by the user** (all seven as recommended):
1. The Mailer port is added now, with a fake for tests. Until ticket 03 connects Resend, the app uses `logOnlyMailer`, which sends nothing and logs only `mail.not_sent` with the kind of message (no address, no text).
2. AI usage rows are kept without a user at purge (`ai_usage.user_id` is nullable, `ON DELETE SET NULL`), so the month's global spending cap stays right. They hold no content.
3. A new `account_deletions` table (user, requested at, scheduled for, cancelled at), as in the spec's data model.
4. The purge runs in the worker's existing sweep, every 2 minutes.
5. During the grace period, scheduling signs the account out on every device. Signing in shows only the deletion page (date, Cancel deletion, Export my data, Sign out). Every other page redirects there, and `/api/captures` answers 401, so captures waiting on the device show "Couldn't send. Sign in to send".
6. No AI work runs: steps, Evaluations and extraction runs are skipped with the new reason `account_deletion` ("Not processed: your account was scheduled for deletion."). After cancelling, the user retries what they want, as for AI off.
7. Scheduling drops the device's saved Capture pages, as sign-out does. Captures waiting on the device stay.

**2026-12-11, implementation notes**

- **Operations** (`account/deletion.ts`): `scheduleDeletion` (upsert, now + 14 days, deletes every session, sends the confirmation), `cancelDeletion`, `getDeletionSchedule`, and `purgeDueAccounts`. The purge deletes the user row. Every user-owned table cascades from it, `ai_usage` is set to null, and an invitation the user used keeps `used_at` but no longer points at them. Accounts are purged one at a time, and a failure is logged and left for the next run.
- **Gate:** `getCurrentUser` now takes `{ auth, db }` and returns `deletionScheduledFor`. `requireUser`, the (app) layout and `/api/captures` turn such a user away. The export endpoint stays open, so they can still export. `getSettings` returns `deletionScheduled`, which the AI gateway (`runTask`), Evaluation (before evidence search) and extraction (before fetching the page) check.
- **Screens:** a "Delete my account" panel in Settings (link to the export, a "Type DELETE to confirm" field, and the error "Type DELETE to confirm."). Afterwards the sign-in page shows "Your account will be deleted on [date]. Sign in before then to cancel." There is a `/deletion` page, and cancelling shows "Deletion cancelled. Your account stays as it was." on the Library. The delete button uses the danger colour with the surface colour for text, so it stays readable in dark mode.
- **Export:** the deletion request is included as `account.deletion` (the ticket 21 guard test required it).
- **Tests:** `deletion.test.ts` (5 tests): schedule, sessions ended and the email's content; cancel and schedule again; no model, evidence search or page fetch for steps, an Evaluation and an extraction run during the grace period; the purge driven by the fake clock (nothing one minute before, everything after); a per-table count of zero for A in every user-owned table; A's AI usage kept anonymised; the invitation unlinked; B's export identical; and C, who cancelled, untouched. It also lists every table with a user id, so a new table needs a decision. Playwright `account-deletion.spec.ts` covers the whole flow in the browser: wrong confirmation, scheduling, the sign-in notice, pages and the capture endpoint closed, cancel, data still there.
- **Fix found while testing** (separate commit): the device capture queue's "being sent" mark lasted 60 s, and nothing tried again after it expired. A send cut off by leaving the page could therefore wait until the next app open. The mark now lasts 15 s and the page tries again after it expires. The Playwright suite then passed 5 times in a row (50 of 50).
- **Open until ticket 03:** the confirmation email is not delivered. Better Auth's `verifications` table (password-reset codes keyed by email, unused so far) is not linked to users. Ticket 03 should make sure the purge removes a deleted user's rows there.
