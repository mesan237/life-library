# 08: Daily reminders by web push

Status: ready-for-agent
Blocked by: 04

Spec: [M2 spec](../spec.md) stories 47–51; "Ports" (Push sender), "Reminders", "Privacy and security"; P44, P49; [UX spec](../../../UX_SPEC.md) §7.8, §7.10.

## What to build

The user can get one daily reminder by web push, at a time they choose, on the devices where they turn it on. It's sent only when a Habit scheduled that day isn't done yet, and it shows only how many are left.

## Acceptance criteria

- [ ] A Push sender port, using the `web-push` library in production. A fake records messages and can be scripted to answer "gone".
- [ ] VAPID keys come from the environment. `.env.example`, `fly.toml` and the RUNBOOK cover them.
- [ ] Settings:
  - a reminder time in 15-minute steps, or off;
  - "Turn on reminders on this device" (stores the subscription) and "Turn off on this device" (deletes it);
  - the iPhone note when push isn't available.
- [ ] `push_subscription` table, with a unique endpoint, plus the user's last-reminded local date.
- [ ] A pg-boss job every 15 minutes sends "N Habits left today" (singular "1 Habit left today") under these conditions:
  - It's sent once per local date, in the user's slot.
  - It's sent only if a scheduled, active Habit isn't done.
  - Subscriptions answered "gone" are deleted.
  - Transient failures are logged by category and not retried that day.
- [ ] The service worker shows the notification and opens Today when it's tapped. The payload holds only the count.
- [ ] The services page lists the push services.
- [ ] Export and purge cover subscriptions.
- [ ] Tests:
  - the slot in two time zones;
  - not sent when all are done, or none is scheduled;
  - once per date;
  - "gone" removal;
  - the payload contains only the count;
  - isolation.
- [ ] Playwright: the subscription flow, with notification permission granted where Chromium allows.
- [ ] Your step: set the VAPID secrets on Fly, and try a reminder on a real Android phone and an installed iPhone app.
