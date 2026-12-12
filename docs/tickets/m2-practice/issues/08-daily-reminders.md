# 08: Daily reminders by web push

Status: done
Blocked by: 04

Spec: [M2 spec](../spec.md) stories 47–51; "Ports" (Push sender), "Reminders", "Privacy and security"; P44, P49; [UX spec](../../../UX_SPEC.md) §7.8, §7.10.

## What to build

The user can get one daily reminder by web push, at a time they choose, on the devices where they turn it on. It's sent only when a Habit scheduled that day isn't done yet, and it shows only how many are left.

## Acceptance criteria

- [x] A Push sender port, using the `web-push` library in production. A fake records messages and can be scripted to answer "gone".
- [x] VAPID keys come from the environment. `.env.example`, `fly.toml` and the RUNBOOK cover them.
- [x] Settings:
  - a reminder time in 15-minute steps, or off;
  - "Turn on reminders on this device" (stores the subscription) and "Turn off on this device" (deletes it);
  - the iPhone note when push isn't available.
- [x] `push_subscription` table, with a unique endpoint, plus the user's last-reminded local date.
- [x] A pg-boss job every 15 minutes sends "N Habits left today" (singular "1 Habit left today") under these conditions:
  - It's sent once per local date, in the user's slot.
  - It's sent only if a scheduled, active Habit isn't done.
  - Subscriptions answered "gone" are deleted.
  - Transient failures are logged by category and not retried that day.
- [x] The service worker shows the notification and opens Today when it's tapped. The payload holds only the count.
- [x] The services page lists the push services.
- [x] Export and purge cover subscriptions.
- [x] Tests:
  - the slot in two time zones;
  - not sent when all are done, or none is scheduled;
  - once per date;
  - "gone" removal;
  - the payload contains only the count;
  - isolation.
- [x] Playwright: the subscription flow, with notification permission granted where Chromium allows.
- [ ] Your step: set the VAPID secrets on Fly, and try a reminder on a real Android phone and an installed iPhone app.

## Comments

Implemented on `feat/08-daily-reminders`.

- **Dependency:** `web-push` 4.0.0. It is an ES module without bundled types, so the community `@types/web-push` (written for 3.x, same functions and options, checked against the 4.0 source) is a dev dependency.
- **Schema:** migration `0021_reminders`.
  - Table `push_subscriptions`: unique endpoint, keys, created time.
  - On users: `reminder_time` (minutes after midnight, 15-minute steps, null when off) and `reminded_on` (local date).
- **Notifications module** (`src/lib/server/notifications/`):
  - The `PushSender` port, with `createWebPushSender` (404 and 410 mean "gone"; other failures are reported by category) and the `testing/fake-push.ts` fake.
  - `readSubscription`, `saveSubscription` (one browser has one endpoint, so it moves to the account now signed in), `deleteSubscription` and `sendDueReminders`.
  - The count comes from the Practice module's `habitsLeftToday` (the same list as Today). The reminder time and date come from Account (`usersWithReminders`, `claimReminder`).
- **Once per local date:** the date is claimed with a conditional update before anything is sent, so two runs can't both send. It is claimed even when nothing is left to do, and failures aren't retried that day.
- **Job:** `practice-reminders`, every 15 minutes, registered with the processing worker only when the three `VAPID_*` variables are set. Otherwise it logs `reminder.disabled`.
- **Settings:**
  - "Daily reminder" (Off, or 00:00 to 23:45) is part of the Practices form.
  - The `ReminderDevice` panel turns reminders on or off for this device through `/api/push-subscription`. It shows the iPhone note when the browser can't receive push, and a message when notifications are blocked.
  - On load, it sends an existing subscription again, so a device that changed accounts follows the one signed in.
- **Service worker:** shows "N Habits left today" from `{count}` and opens Today when tapped. `reminder-wording.ts` holds the text and the time list.
- **Services page, `.env.example`, `fly.toml` (a comment: the keys are secrets) and RUNBOOK** (step 6, the `fly secrets` block, and the `reminder.*` log events) are updated.
- **Export** has `pushSubscriptions` (endpoint and created time; the encryption keys are left out) and `settings.reminderTime`. The purge guard lists the table, and `seedLibrary` adds a subscription.
- **Tests:** `notifications/reminders.test.ts` (9).
- **E2E:** `e2e/reminders.spec.ts` (slot 16).
  - It runs in Chromium's new headless mode, because the old headless shell always denies notifications.
  - Headless Chromium has no push service, so the test replaces `PushManager.subscribe` / `getSubscription` in the page. The permission, the server's storage and the on/off states are real.
- **Left for the operator:** the unticked "Your step" (VAPID secrets on Fly, a real Android phone and an installed iPhone app).
