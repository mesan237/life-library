import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { updatePracticeSettings } from "../account";
import { completions, experiments, practiceSchedules, practices } from "../db/schema";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import { createTestUser } from "../testing/users";
import {
  adoptPractice,
  changeSchedule,
  createPractice,
  getPractice,
  scheduleOn,
  setActionDone,
  setHabitDone,
  todayView,
  type PracticeDependencies,
} from "./index";

const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

describe("practice: Completions, schedule versions and Today", () => {
  let database: TestDatabase;
  let clock: FakeClock;
  let deps: PracticeDependencies;

  beforeAll(async () => {
    database = await createTestDatabase();
    clock = createFakeClock();
    deps = { db: database.db, clock };
  });

  beforeEach(() => {
    // Saturday 12 December 2026, 15:00 UTC.
    clock.set(new Date("2026-12-12T15:00:00Z"));
  });

  afterAll(async () => {
    await database.close();
  });

  /** A queued Practice whose risk check found Low. */
  async function queued(
    userId: string,
    {
      kind = "habit",
      weekdays = EVERY_DAY,
      title,
    }: {
      kind?: "habit" | "action";
      weekdays?: number[];
      title?: string;
    } = {}
  ) {
    const result = await createPractice(deps, userId, {
      kind,
      title: title ?? `Practice ${randomUUID().slice(0, 8)}`,
      weekdays,
    });
    if (!result.ok) throw new Error(result.reason);
    await database.db
      .update(practices)
      .set({ riskCheckStatus: "completed", riskCheckLevel: "low" })
      .where(eq(practices.id, result.practiceId));
    return result.practiceId;
  }

  /** Adopted at `at` (default: the clock's now), then the clock is put back. */
  async function adopted(
    userId: string,
    options: Parameters<typeof queued>[1] & { at?: string; days?: number } = {}
  ) {
    const now = clock.now();
    if (options.at) clock.set(new Date(options.at));
    const practiceId = await queued(userId, options);
    const result = await adoptPractice(deps, userId, practiceId, {
      experimentDays: options.days,
      acknowledgedElevated: false,
      acknowledgedNotSupported: false,
    });
    if (!result.ok) throw new Error(result.reason);
    clock.set(now);
    return practiceId;
  }

  const countOf = (practiceId: string) =>
    database.db.$count(completions, eq(completions.practiceId, practiceId));

  const mark = (userId: string, practiceId: string, date: string, done = true) =>
    setHabitDone(deps, userId, practiceId, date, done);

  it("marks today and the two previous days, and refuses any other day", async () => {
    const userId = await createTestUser(database.db);
    const habit = await adopted(userId, { at: "2026-12-05T12:00:00Z" });

    for (const date of ["2026-12-12", "2026-12-11", "2026-12-10"])
      expect(await mark(userId, habit, date)).toEqual({ ok: true });
    expect(await countOf(habit)).toBe(3);

    for (const date of ["2026-12-09", "2026-12-13", "2026-02-30", "yesterday", ""])
      expect(await mark(userId, habit, date)).toEqual({ ok: false, reason: "outside_window" });

    expect(await mark(userId, habit, "2026-12-10", false)).toEqual({ ok: true });
    expect(await countOf(habit)).toBe(2);
  });

  it("keeps one Completion per date, however often it is marked", async () => {
    const userId = await createTestUser(database.db);
    const habit = await adopted(userId);
    await mark(userId, habit, "2026-12-12");
    await mark(userId, habit, "2026-12-12");
    expect(await countOf(habit)).toBe(1);
    expect(await mark(userId, habit, "2026-12-12", false)).toEqual({ ok: true });
    expect(await mark(userId, habit, "2026-12-12", false)).toEqual({ ok: true });
    expect(await countOf(habit)).toBe(0);
  });

  it("refuses a day the schedule doesn't include", async () => {
    const userId = await createTestUser(database.db);
    const habit = await adopted(userId, { weekdays: [1, 3, 5], at: "2026-12-01T12:00:00Z" });
    expect(await mark(userId, habit, "2026-12-12")).toEqual({ ok: false, reason: "not_scheduled" });
    expect(await mark(userId, habit, "2026-12-11")).toEqual({ ok: true }); // Friday
    expect(await mark(userId, habit, "2026-12-10")).toEqual({ ok: false, reason: "not_scheduled" });
  });

  it("refuses queued, inactive and not-yet-adopted days, and Actions", async () => {
    const userId = await createTestUser(database.db);
    const waiting = await queued(userId);
    expect(await mark(userId, waiting, "2026-12-12")).toEqual({ ok: false, reason: "not_adopted" });

    const dropped = await adopted(userId, { at: "2026-12-01T12:00:00Z" });
    await database.db.update(practices).set({ state: "inactive" }).where(eq(practices.id, dropped));
    expect(await mark(userId, dropped, "2026-12-12")).toEqual({ ok: false, reason: "not_adopted" });

    const fresh = await adopted(userId);
    expect(await mark(userId, fresh, "2026-12-11")).toEqual({ ok: false, reason: "before_start" });

    const action = await adopted(userId, { kind: "action" });
    expect(await mark(userId, action, "2026-12-12")).toEqual({ ok: false, reason: "wrong_kind" });
    expect(await mark(userId, randomUUID(), "2026-12-12")).toEqual({
      ok: false,
      reason: "not_found",
    });
  });

  it("applies a schedule change from today on, so past days keep their schedule", async () => {
    const userId = await createTestUser(database.db);
    const habit = await adopted(userId, { weekdays: [1, 2, 3, 4, 5], at: "2026-12-01T12:00:00Z" });

    // Saturday the 12th: weekends only from now on.
    expect(await changeSchedule(deps, userId, habit, [7, 6, 6])).toEqual({ ok: true });
    expect((await getPractice(deps, userId, habit))?.weekdays).toEqual([6, 7]);
    expect(await mark(userId, habit, "2026-12-12")).toEqual({ ok: true }); // Saturday, new
    expect(await mark(userId, habit, "2026-12-11")).toEqual({ ok: true }); // Friday, old
    expect(await scheduleOn(deps, userId, habit, "2026-12-11")).toEqual([1, 2, 3, 4, 5]);

    // Monday the 14th.
    clock.set(new Date("2026-12-14T15:00:00Z"));
    expect(await mark(userId, habit, "2026-12-13")).toEqual({ ok: true }); // Sunday
    expect(await mark(userId, habit, "2026-12-14")).toEqual({ ok: false, reason: "not_scheduled" });

    // Two changes on one day keep one version for that day; going back to the
    // schedule already in force adds none.
    await changeSchedule(deps, userId, habit, [1]);
    await changeSchedule(deps, userId, habit, [2]);
    const versions = () =>
      database.db.$count(practiceSchedules, eq(practiceSchedules.practiceId, habit));
    expect(await versions()).toBe(3);
    expect(await scheduleOn(deps, userId, habit, "2026-12-14")).toEqual([2]);
    await changeSchedule(deps, userId, habit, [6, 7]);
    expect(await versions()).toBe(2);
    expect(await scheduleOn(deps, userId, habit, "2026-12-14")).toEqual([6, 7]);
  });

  it("refuses a schedule change for a queued Habit, an Action or no day", async () => {
    const userId = await createTestUser(database.db);
    expect(await changeSchedule(deps, userId, await queued(userId), [1])).toEqual({
      ok: false,
      reason: "not_adopted",
    });
    expect(
      await changeSchedule(deps, userId, await adopted(userId, { kind: "action" }), [1])
    ).toEqual({ ok: false, reason: "wrong_kind" });
    expect(await changeSchedule(deps, userId, await adopted(userId), [0, 8])).toEqual({
      ok: false,
      reason: "schedule_empty",
    });
  });

  it("follows the user's day around midnight in Toronto and Douala", async () => {
    const toronto = await createTestUser(database.db);
    await updatePracticeSettings(database.db, toronto, {
      timeZone: "America/Toronto",
      experimentLimit: 3,
    });
    const late = await adopted(toronto, { at: "2026-12-05T17:00:00Z" });
    // 03:30 UTC on the 13th is 22:30 on the 12th in Toronto.
    clock.set(new Date("2026-12-13T03:30:00Z"));
    expect(await mark(toronto, late, "2026-12-13")).toEqual({
      ok: false,
      reason: "outside_window",
    });
    expect(await mark(toronto, late, "2026-12-12")).toEqual({ ok: true });
    expect(await mark(toronto, late, "2026-12-10")).toEqual({ ok: true });
    expect(await mark(toronto, late, "2026-12-09")).toEqual({
      ok: false,
      reason: "outside_window",
    });
    expect((await todayView(deps, toronto, 0)).date).toBe("2026-12-12");

    const douala = await createTestUser(database.db);
    await updatePracticeSettings(database.db, douala, {
      timeZone: "Africa/Douala",
      experimentLimit: 3,
    });
    const early = await adopted(douala, { at: "2026-12-05T17:00:00Z" });
    // 23:30 UTC on the 12th is 00:30 on the 13th in Douala.
    clock.set(new Date("2026-12-12T23:30:00Z"));
    expect(await mark(douala, early, "2026-12-13")).toEqual({ ok: true });
    expect(await mark(douala, early, "2026-12-11")).toEqual({ ok: true });
    expect(await mark(douala, early, "2026-12-10")).toEqual({
      ok: false,
      reason: "outside_window",
    });
    expect((await todayView(deps, douala, 2)).date).toBe("2026-12-11");
  });

  it("moves the window with the clock change in Toronto", async () => {
    const userId = await createTestUser(database.db);
    await updatePracticeSettings(database.db, userId, {
      timeZone: "America/Toronto",
      experimentLimit: 3,
    });
    const habit = await adopted(userId, { at: "2027-03-01T17:00:00Z" });

    // 04:30 UTC on 14 March 2027 is 23:30 on the 13th (EST, before the change at 02:00).
    clock.set(new Date("2027-03-14T04:30:00Z"));
    expect(await mark(userId, habit, "2027-03-14")).toEqual({
      ok: false,
      reason: "outside_window",
    });
    expect(await mark(userId, habit, "2027-03-13")).toEqual({ ok: true });
    expect(await mark(userId, habit, "2027-03-11")).toEqual({ ok: true });

    // 03:30 UTC on the 15th is 23:30 on the 14th (EDT, after it).
    clock.set(new Date("2027-03-15T03:30:00Z"));
    expect(await mark(userId, habit, "2027-03-15")).toEqual({
      ok: false,
      reason: "outside_window",
    });
    expect(await mark(userId, habit, "2027-03-14")).toEqual({ ok: true });
    expect(await mark(userId, habit, "2027-03-12")).toEqual({ ok: true });
    expect(await mark(userId, habit, "2027-03-11")).toEqual({
      ok: false,
      reason: "outside_window",
    });
  });

  it("marks an Action done with one Completion, and reopens it", async () => {
    const userId = await createTestUser(database.db);
    const action = await adopted(userId, { kind: "action" });

    expect(await setActionDone(deps, userId, action, true)).toEqual({ ok: true });
    expect(await setActionDone(deps, userId, action, true)).toEqual({ ok: true });
    expect((await getPractice(deps, userId, action))?.state).toBe("done");
    const rows = await database.db
      .select({ localDate: completions.localDate })
      .from(completions)
      .where(eq(completions.practiceId, action));
    expect(rows).toEqual([{ localDate: "2026-12-12" }]);

    expect(await setActionDone(deps, userId, action, false)).toEqual({ ok: true });
    expect((await getPractice(deps, userId, action))?.state).toBe("open");
    expect(await countOf(action)).toBe(0);

    expect(
      await setActionDone(deps, userId, await queued(userId, { kind: "action" }), true)
    ).toEqual({ ok: false, reason: "not_adopted" });
    expect(await setActionDone(deps, userId, await adopted(userId), true)).toEqual({
      ok: false,
      reason: "wrong_kind",
    });
  });

  it("lists reviews due, the day's Habits, open Actions and the queue size", async () => {
    const userId = await createTestUser(database.db);
    const ended = await adopted(userId, {
      title: "Ended Habit",
      at: "2026-12-01T12:00:00Z",
      days: 7,
    });
    const saturdays = await adopted(userId, {
      title: "Saturday Habit",
      weekdays: [6],
      at: "2026-12-10T12:00:00Z",
    });
    await queued(userId, { title: "Waiting" });
    const open = await adopted(userId, { kind: "action", title: "Open Action" });
    clock.advance(1_000); // Listed oldest first.
    const finished = await adopted(userId, { kind: "action", title: "Finished Action" });
    await setActionDone(deps, userId, finished, true);
    await mark(userId, saturdays, "2026-12-12");

    expect(await todayView(deps, userId, 0)).toEqual({
      date: "2026-12-12",
      daysAgo: 0,
      reviewsDue: [{ practiceId: ended, title: "Ended Habit", endDate: "2026-12-07" }],
      habits: [
        {
          id: ended,
          title: "Ended Habit",
          done: false,
          routine: null,
          experiment: { day: 7, length: 7 },
        },
        {
          id: saturdays,
          title: "Saturday Habit",
          done: true,
          routine: null,
          experiment: { day: 3, length: 21 },
        },
      ],
      actions: [
        { id: open, title: "Open Action", done: false },
        { id: finished, title: "Finished Action", done: true },
      ],
      queueSize: 1,
      hasPractices: true,
    });

    // Friday: the Saturday Habit isn't scheduled, and the Action wasn't done that day.
    const yesterday = await todayView(deps, userId, 1);
    expect(yesterday.date).toBe("2026-12-11");
    expect(yesterday.habits.map((habit) => habit.title)).toEqual(["Ended Habit"]);
    expect(yesterday.actions.map((action) => action.title)).toEqual(["Open Action"]);
    expect(yesterday.reviewsDue).toHaveLength(1);
    expect((await todayView(deps, userId, 5)).date).toBe("2026-12-12");

    // Once reviewed and Established, it has no Experiment and no review due.
    await database.db
      .update(experiments)
      .set({ outcome: "integrated", reviewedAt: clock.now() })
      .where(eq(experiments.practiceId, ended));
    await database.db
      .update(practices)
      .set({ state: "established" })
      .where(eq(practices.id, ended));
    const after = await todayView(deps, userId, 0);
    expect(after.reviewsDue).toEqual([]);
    expect(after.habits[0]).toEqual({
      id: ended,
      title: "Ended Habit",
      done: false,
      routine: null,
      experiment: null,
    });
  });

  it("shows an empty Today to a user without Practices", async () => {
    const userId = await createTestUser(database.db);
    expect(await todayView(deps, userId, 0)).toEqual({
      date: "2026-12-12",
      daysAgo: 0,
      reviewsDue: [],
      habits: [],
      actions: [],
      queueSize: 0,
      hasPractices: false,
    });
  });

  it("never lets another user read or change a Practice's Completions", async () => {
    const owner = await createTestUser(database.db);
    const other = await createTestUser(database.db);
    const habit = await adopted(owner);
    const action = await adopted(owner, { kind: "action" });

    expect(await mark(other, habit, "2026-12-12")).toEqual({ ok: false, reason: "not_found" });
    expect(await setActionDone(deps, other, action, true)).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await changeSchedule(deps, other, habit, [1])).toEqual({
      ok: false,
      reason: "not_found",
    });
    await mark(owner, habit, "2026-12-12");
    const view = await todayView(deps, other, 0);
    expect(view.habits).toEqual([]);
    expect(view.actions).toEqual([]);
    expect(view.hasPractices).toBe(false);
    expect(
      await database.db.$count(
        completions,
        and(eq(completions.userId, other), eq(completions.practiceId, habit))
      )
    ).toBe(0);
  });
});
