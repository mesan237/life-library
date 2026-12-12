import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getPracticeSettings, updatePracticeSettings } from "../account";
import { practices, pushSubscriptions } from "../db/schema";
import { adoptPractice, createPractice, setHabitDone } from "../practice";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createFakePush, type FakePush } from "../testing/fake-push";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import { createTestUser } from "../testing/users";
import {
  deleteSubscription,
  readSubscription,
  reminderPayload,
  saveSubscription,
  sendDueReminders,
} from "./index";

const EVERY = [1, 2, 3, 4, 5, 6, 7];
const KEYS = {
  p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQ",
  auth: "tBHItJI5svbpez7KI4CCXg",
};

describe("notifications: daily reminders", () => {
  let database: TestDatabase;
  let clock: FakeClock;
  let push: FakePush;

  beforeAll(async () => {
    database = await createTestDatabase();
    clock = createFakeClock();
    push = createFakePush();
  });

  beforeEach(() => {
    clock.set(new Date("2026-12-12T08:00:00Z")); // Saturday
    push.sent.length = 0;
    push.answers.clear();
  });

  afterAll(async () => {
    await database.close();
  });

  const deps = () => ({ db: database.db, clock });
  const run = () => sendDueReminders({ db: database.db, clock, push });

  /** A user with Habits adopted a week ago, a reminder time and one device. */
  async function userWith({
    timeZone = "UTC",
    reminderTime = 8 * 60,
    habits = [EVERY],
  }: { timeZone?: string; reminderTime?: number | null; habits?: number[][] } = {}) {
    const userId = await createTestUser(database.db);
    await updatePracticeSettings(database.db, userId, {
      timeZone,
      experimentLimit: 10,
      reminderTime,
    });
    const now = clock.now();
    clock.set(new Date("2026-12-05T12:00:00Z"));
    const ids: string[] = [];
    for (const weekdays of habits) {
      const created = await createPractice(deps(), userId, {
        kind: "habit",
        title: `Habit ${randomUUID().slice(0, 8)}`,
        weekdays,
      });
      if (!created.ok) throw new Error(created.reason);
      await database.db
        .update(practices)
        .set({ riskCheckStatus: "completed", riskCheckLevel: "low" })
        .where(eq(practices.id, created.practiceId));
      await adoptPractice(deps(), userId, created.practiceId, {
        acknowledgedElevated: false,
        acknowledgedNotSupported: false,
      });
      ids.push(created.practiceId);
    }
    clock.set(now);
    const endpoint = `https://push.example/${randomUUID()}`;
    await saveSubscription(deps(), userId, { endpoint, keys: KEYS });
    return { userId, habits: ids, endpoint };
  }

  const sentTo = (endpoint: string) => push.sent.filter((message) => message.endpoint === endpoint);

  it("sends the count, and only the count, in the user's 15-minute slot", async () => {
    const { endpoint } = await userWith({ habits: [EVERY, EVERY] });
    clock.set(new Date("2026-12-12T07:59:00Z"));
    await run();
    expect(sentTo(endpoint)).toEqual([]);

    clock.set(new Date("2026-12-12T08:00:30Z"));
    await run();
    expect(sentTo(endpoint)).toEqual([{ endpoint, payload: '{"count":2}' }]);
    expect(JSON.parse(reminderPayload(2))).toEqual({ count: 2 });
  });

  it("follows the user's time zone: Toronto and Douala", async () => {
    // 07:30 local in each.
    const toronto = await userWith({ timeZone: "America/Toronto", reminderTime: 7 * 60 + 30 });
    const douala = await userWith({ timeZone: "Africa/Douala", reminderTime: 7 * 60 + 30 });

    clock.set(new Date("2026-12-12T06:30:00Z")); // 07:30 in Douala, 01:30 in Toronto
    await run();
    expect(sentTo(douala.endpoint)).toHaveLength(1);
    expect(sentTo(toronto.endpoint)).toEqual([]);

    clock.set(new Date("2026-12-12T12:44:00Z")); // 07:44 in Toronto: still the slot
    await run();
    expect(sentTo(toronto.endpoint)).toHaveLength(1);
    expect(sentTo(douala.endpoint)).toHaveLength(1);
  });

  it("sends once per local date, however often the job runs", async () => {
    const { userId, endpoint } = await userWith();
    await run();
    clock.set(new Date("2026-12-12T08:10:00Z"));
    await run();
    expect(sentTo(endpoint)).toHaveLength(1);
    const settings = await getPracticeSettings(database.db, userId);
    expect(settings?.reminderTime).toBe(480);

    clock.set(new Date("2026-12-13T08:05:00Z"));
    await run();
    expect(sentTo(endpoint)).toHaveLength(2);
  });

  it("sends nothing when every scheduled Habit is done, none is scheduled, or it's off", async () => {
    const done = await userWith();
    await setHabitDone(deps(), done.userId, done.habits[0] ?? "", "2026-12-12", true);
    const weekdaysOnly = await userWith({ habits: [[1, 2, 3, 4, 5]] }); // Saturday
    const off = await userWith({ reminderTime: null });
    await run();
    expect(sentTo(done.endpoint)).toEqual([]);
    expect(sentTo(weekdaysOnly.endpoint)).toEqual([]);
    expect(sentTo(off.endpoint)).toEqual([]);
  });

  it("says 1 when one of two Habits is left", async () => {
    const { userId, habits, endpoint } = await userWith({ habits: [EVERY, EVERY] });
    await setHabitDone(deps(), userId, habits[0] ?? "", "2026-12-12", true);
    await run();
    expect(sentTo(endpoint)).toEqual([{ endpoint, payload: '{"count":1}' }]);
  });

  it("deletes subscriptions the push service calls gone, and keeps the others on failure", async () => {
    const { userId, endpoint } = await userWith();
    const second = `https://push.example/${randomUUID()}`;
    await saveSubscription(deps(), userId, { endpoint: second, keys: KEYS });
    push.answers.set(endpoint, { status: "gone" });
    push.answers.set(second, { status: "failed", category: "http_500" });

    expect(await run()).toMatchObject({ gone: 1, failed: 1 });
    const left = await database.db
      .select({ endpoint: pushSubscriptions.endpoint })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, userId));
    expect(left).toEqual([{ endpoint: second }]);

    // Not retried that day.
    clock.set(new Date("2026-12-12T08:05:00Z"));
    await run();
    expect(sentTo(second)).toHaveLength(1);
  });

  it("checks what a browser sends before storing it, and moves a shared device", async () => {
    expect(readSubscription({ endpoint: "https://push.example/a", keys: KEYS })).not.toBeNull();
    expect(readSubscription({ endpoint: "http://push.example/a", keys: KEYS })).toBeNull();
    expect(readSubscription({ endpoint: "not a url", keys: KEYS })).toBeNull();
    expect(
      readSubscription({ endpoint: "https://push.example/a", keys: { p256dh: "a b", auth: "x" } })
    ).toBeNull();
    expect(readSubscription(null)).toBeNull();

    // One browser, two accounts in turn: the subscription follows the one signed in.
    const first = await createTestUser(database.db);
    const second = await createTestUser(database.db);
    const endpoint = `https://push.example/${randomUUID()}`;
    await saveSubscription(deps(), first, { endpoint, keys: KEYS });
    await saveSubscription(deps(), second, { endpoint, keys: KEYS });
    const rows = await database.db
      .select({ userId: pushSubscriptions.userId })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.endpoint, endpoint));
    expect(rows).toEqual([{ userId: second }]);
  });

  it("never lets another user remove a subscription, nor counts their Habits", async () => {
    const owner = await userWith();
    const other = await createTestUser(database.db);
    expect(await deleteSubscription(deps(), other, owner.endpoint)).toBe(false);
    expect(await deleteSubscription(deps(), owner.userId, owner.endpoint)).toBe(true);

    // Another user's reminder counts only their own Habits: here, none.
    const empty = await userWith({ habits: [] });
    await run();
    expect(sentTo(empty.endpoint)).toEqual([]);
    expect(sentTo(owner.endpoint)).toEqual([]);
  });

  it("refuses a reminder time off the 15-minute steps", async () => {
    const userId = await createTestUser(database.db);
    expect(
      await updatePracticeSettings(database.db, userId, {
        timeZone: "UTC",
        experimentLimit: 3,
        reminderTime: 7 * 60 + 10,
      })
    ).toEqual({ ok: false, reason: "reminder_invalid" });
  });
});
