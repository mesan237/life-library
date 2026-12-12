// Notifications module (M2 ticket 08): web-push subscriptions and the daily
// reminder (P44, P49; M2 spec, "Reminders"). Sending goes through the Push
// sender port. The payload holds only the count; logs hold ids and outcomes.
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { claimReminder, usersWithReminders } from "../account";
import type { Clock } from "../clock";
import type { Database } from "../db";
import { pushSubscriptions } from "../db/schema";
import { localDate, localMinutes } from "../local-date";
import { log } from "../log";
import { habitsLeftToday } from "../practice";

export type PushTarget = { endpoint: string; p256dh: string; auth: string };

export type PushResult =
  | { status: "sent" }
  /** The push service answered 404 or 410: the subscription no longer exists. */
  | { status: "gone" }
  /** Anything else; `category` is safe to log (an HTTP status or an error class). */
  | { status: "failed"; category: string };

/** Push sender port: sends one encrypted message to one subscription. */
export type PushSender = {
  send(target: PushTarget, payload: string): Promise<PushResult>;
};

export type SubscriptionInput = {
  endpoint: string;
  keys: { p256dh: string; auth: string };
};

/** What the browser's PushSubscription.toJSON() gave, if it looks like one. */
export function readSubscription(value: unknown): SubscriptionInput | null {
  if (typeof value !== "object" || value === null) return null;
  const { endpoint, keys } = value as { endpoint?: unknown; keys?: unknown };
  if (typeof endpoint !== "string" || typeof keys !== "object" || keys === null) return null;
  const { p256dh, auth } = keys as { p256dh?: unknown; auth?: unknown };
  if (typeof p256dh !== "string" || typeof auth !== "string") return null;
  if (endpoint.length > 2000 || !URL.canParse(endpoint)) return null;
  if (new URL(endpoint).protocol !== "https:") return null;
  const key = /^[A-Za-z0-9_-]{1,200}={0,2}$/;
  if (!key.test(p256dh) || !key.test(auth)) return null;
  return { endpoint, keys: { p256dh, auth } };
}

/**
 * Stores this device's subscription for the user. A browser has one endpoint,
 * so if another account signed in on it before, the subscription moves here.
 */
export async function saveSubscription(
  { db, clock }: { db: Database; clock: Clock },
  userId: string,
  input: SubscriptionInput
): Promise<void> {
  const values = {
    userId,
    p256dh: input.keys.p256dh,
    auth: input.keys.auth,
    createdAt: clock.now(),
  };
  await db
    .insert(pushSubscriptions)
    .values({ id: randomUUID(), endpoint: input.endpoint, ...values })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: values });
}

/** Deletes one of the user's subscriptions. Returns false if it was not theirs. */
export async function deleteSubscription(
  { db }: { db: Database },
  userId: string,
  endpoint: string
): Promise<boolean> {
  const deleted = await db
    .delete(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)))
    .returning({ id: pushSubscriptions.id });
  return deleted.length > 0;
}

/** How long a push service keeps a reminder for a phone that is offline. */
export const REMINDER_TTL_SECONDS = 4 * 60 * 60;

/** The reminder's payload: the count, nothing else (P49). */
export const reminderPayload = (count: number) => JSON.stringify({ count });

/** The length of a reminder slot, and of the interval between job runs. */
export const REMINDER_SLOT_MINUTES = 15;

/**
 * Sends the daily reminders that are due (run every 15 minutes). For each user
 * whose reminder time starts the current 15-minute slot in their time zone, not
 * yet reminded that local date: when Habits scheduled today aren't all done,
 * sends the count to each of their subscriptions. Gone subscriptions are
 * deleted; other failures are logged and not retried that day.
 */
export async function sendDueReminders({
  db,
  clock,
  push,
}: {
  db: Database;
  clock: Clock;
  push: PushSender;
}): Promise<{ due: number; sent: number; gone: number; failed: number }> {
  const now = clock.now();
  const totals = { due: 0, sent: 0, gone: 0, failed: 0 };
  for (const user of await usersWithReminders(db)) {
    const minutes = localMinutes(now, user.timeZone);
    if (minutes < user.reminderTime || minutes >= user.reminderTime + REMINDER_SLOT_MINUTES)
      continue;
    const today = localDate(now, user.timeZone);
    if (user.remindedOn === today || !(await claimReminder(db, user.id, today))) continue;
    totals.due += 1;
    const left = await habitsLeftToday({ db, clock }, user.id);
    if (left === 0) continue;
    const targets = await db
      .select({
        endpoint: pushSubscriptions.endpoint,
        p256dh: pushSubscriptions.p256dh,
        auth: pushSubscriptions.auth,
      })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, user.id));
    for (const target of targets) {
      const result = await push.send(target, reminderPayload(left));
      if (result.status === "sent") totals.sent += 1;
      else if (result.status === "gone") {
        totals.gone += 1;
        await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, target.endpoint));
      } else {
        totals.failed += 1;
        log.warn("reminder.send_failed", { userId: user.id, category: result.category });
      }
    }
  }
  log.info("reminder.run", totals);
  return totals;
}

export { createWebPushSender, parsePushConfig, type PushConfig } from "./web-push";
