import { randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { updatePracticeSettings, updateSettings } from "../account";
import type { GatewayDependencies } from "../ai";
import { aiUsage, experiments, practices } from "../db/schema";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createFakeModel, type FakeModel } from "../testing/fake-model";
import { createFakeQueue, type FakeQueue } from "../testing/fake-queue";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import { createTestUser } from "../testing/users";
import {
  activeExperiments,
  adoptPractice,
  changeSchedule,
  createPractice,
  editPractice,
  experimentProgress,
  getPractice,
  recentRecord,
  requeuePractice,
  reviewExperiment,
  runRiskCheck,
  scheduleOn,
  setHabitDone,
  stopHabit,
  todayView,
  type PracticeDependencies,
  type ReviewInput,
} from "./index";

const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];
const at = (iso: string) => new Date(`${iso}T12:00:00Z`);

describe("practice: Experiment progress and review", () => {
  let database: TestDatabase;
  let clock: FakeClock;
  let model: FakeModel;
  let queue: FakeQueue;
  let deps: PracticeDependencies;
  let gateway: GatewayDependencies;

  beforeAll(async () => {
    database = await createTestDatabase();
    clock = createFakeClock();
    model = createFakeModel();
    queue = createFakeQueue();
    deps = { db: database.db, clock, queue };
    gateway = {
      db: database.db,
      clock,
      provider: model,
      models: { model: "anthropic:claude-haiku-5-5" },
      limits: { userMonthlyBudgetUsd: 1, globalMonthlyCapUsd: 8 },
    };
  });

  beforeEach(async () => {
    // Saturday 12 December 2026.
    clock.set(at("2026-12-12"));
    queue.take();
    await database.db.delete(aiUsage);
  });

  afterAll(async () => {
    await database.close();
  });

  /** A Habit adopted on `on` (YYYY-MM-DD), its risk check completed at Low; the clock is put back. */
  async function habit(
    userId: string,
    {
      on,
      weekdays = EVERY_DAY,
      days,
      title,
    }: {
      on?: string;
      weekdays?: number[];
      days?: number;
      title?: string;
    } = {}
  ) {
    const now = clock.now();
    if (on) clock.set(at(on));
    const created = await createPractice(deps, userId, {
      kind: "habit",
      title: title ?? `Habit ${randomUUID().slice(0, 8)}`,
      weekdays,
    });
    if (!created.ok) throw new Error(created.reason);
    await database.db
      .update(practices)
      .set({ riskCheckStatus: "completed", riskCheckLevel: "low" })
      .where(eq(practices.id, created.practiceId));
    const adopted = await adoptPractice(deps, userId, created.practiceId, {
      experimentDays: days,
      acknowledgedElevated: false,
      acknowledgedNotSupported: false,
    });
    if (!adopted.ok) throw new Error(adopted.reason);
    clock.set(now);
    queue.take();
    return created.practiceId;
  }

  async function markOn(userId: string, practiceId: string, date: string) {
    const now = clock.now();
    clock.set(at(date));
    const result = await setHabitDone(deps, userId, practiceId, date, true);
    clock.set(now);
    if (!result.ok) throw new Error(result.reason);
  }

  const review = (userId: string, practiceId: string, input: ReviewInput) =>
    reviewExperiment(deps, userId, practiceId, input);

  const experimentsOf = (practiceId: string) =>
    database.db
      .select({
        startDate: experiments.startDate,
        endDate: experiments.endDate,
        outcome: experiments.outcome,
        reviewNote: experiments.reviewNote,
        reviewedAt: experiments.reviewedAt,
        waitingForRiskCheck: experiments.waitingForRiskCheck,
      })
      .from(experiments)
      .where(eq(experiments.practiceId, practiceId))
      .orderBy(experiments.createdAt);

  it("counts progress on scheduled days only, following schedule changes", async () => {
    const userId = await createTestUser(database.db);
    // Monday 7 December; Monday, Wednesday and Friday.
    const practiceId = await habit(userId, { on: "2026-12-07", weekdays: [1, 3, 5] });
    await markOn(userId, practiceId, "2026-12-07");
    await markOn(userId, practiceId, "2026-12-09");

    expect(await experimentProgress(deps, userId, practiceId)).toEqual({
      startDate: "2026-12-07",
      endDate: "2026-12-27",
      length: 21,
      day: 6,
      scheduledDays: 3,
      doneDays: 2,
      reviewDue: false,
      waitingForRiskCheck: false,
    });

    // Every day from Saturday the 12th: today counts, the weekdays before keep their schedule.
    await changeSchedule(deps, userId, practiceId, EVERY_DAY);
    expect(await experimentProgress(deps, userId, practiceId)).toMatchObject({
      scheduledDays: 4,
      doneDays: 2,
    });

    // After the end date, only the days up to it count, and the day stays at the length.
    clock.set(at("2027-01-03"));
    expect(await experimentProgress(deps, userId, practiceId)).toMatchObject({
      day: 21,
      scheduledDays: 3 + 16,
      reviewDue: true,
    });
  });

  it("becomes review due on its last day, in the user's time zone", async () => {
    const userId = await createTestUser(database.db);
    await updatePracticeSettings(database.db, userId, {
      timeZone: "Africa/Douala",
      experimentLimit: 3,
    });
    const practiceId = await habit(userId, { on: "2026-12-01", days: 7 });

    // 22:30 UTC on the 6th is 23:30 in Douala: one more day to go.
    clock.set(new Date("2026-12-06T22:30:00Z"));
    expect((await experimentProgress(deps, userId, practiceId))?.reviewDue).toBe(false);
    expect((await todayView(deps, userId, 0)).reviewsDue).toEqual([]);

    // 23:30 UTC is 00:30 on the 7th there, the end date.
    clock.set(new Date("2026-12-06T23:30:00Z"));
    expect((await experimentProgress(deps, userId, practiceId))?.reviewDue).toBe(true);
    expect((await todayView(deps, userId, 0)).reviewsDue).toEqual([
      expect.objectContaining({ practiceId, endDate: "2026-12-07" }),
    ]);
  });

  it("keeps a Habit: it becomes Established and stops counting toward the limit", async () => {
    const userId = await createTestUser(database.db);
    await updatePracticeSettings(database.db, userId, {
      timeZone: "UTC",
      experimentLimit: 1,
    });
    const practiceId = await habit(userId, { on: "2026-11-20" });

    expect(
      await review(userId, practiceId, { outcome: "integrated", note: "  Easier than I thought. " })
    ).toEqual({ ok: true, outcome: "integrated", waitingForRiskCheck: false });
    expect((await getPractice(deps, userId, practiceId))?.state).toBe("established");
    expect(await experimentsOf(practiceId)).toEqual([
      expect.objectContaining({
        outcome: "integrated",
        reviewNote: "Easier than I thought.",
        reviewedAt: clock.now(),
      }),
    ]);
    expect(await activeExperiments(deps, userId)).toEqual([]);
    await habit(userId); // The limit of 1 has room again.
  });

  it("drops a Habit: it becomes inactive and leaves Today", async () => {
    const userId = await createTestUser(database.db);
    const practiceId = await habit(userId, { on: "2026-12-01" });
    expect(await review(userId, practiceId, { outcome: "dropped" })).toMatchObject({ ok: true });
    expect((await getPractice(deps, userId, practiceId))?.state).toBe("inactive");
    expect((await todayView(deps, userId, 0)).habits).toEqual([]);
    expect(await experimentsOf(practiceId)).toEqual([
      expect.objectContaining({ outcome: "dropped", reviewNote: null }),
    ]);
  });

  it("refuses a bad outcome, a long note, and a Habit without a running Experiment", async () => {
    const userId = await createTestUser(database.db);
    const practiceId = await habit(userId);
    expect(await review(userId, practiceId, { outcome: "kept" })).toEqual({
      ok: false,
      reason: "outcome_invalid",
    });
    expect(
      await review(userId, practiceId, { outcome: "integrated", note: "é".repeat(1001) })
    ).toEqual({ ok: false, reason: "note_too_long" });
    expect(
      await review(userId, practiceId, { outcome: "integrated", note: "é".repeat(1000) })
    ).toMatchObject({ ok: true });
    expect(await review(userId, practiceId, { outcome: "dropped" })).toEqual({
      ok: false,
      reason: "not_in_experiment",
    });
    expect(await review(userId, randomUUID(), { outcome: "dropped" })).toEqual({
      ok: false,
      reason: "not_found",
    });
  });

  it("reviews early with Review now, keeping the planned end date", async () => {
    const userId = await createTestUser(database.db);
    const practiceId = await habit(userId, { on: "2026-12-10" });
    expect((await experimentProgress(deps, userId, practiceId))?.reviewDue).toBe(false);
    await review(userId, practiceId, { outcome: "integrated" });
    expect(await experimentsOf(practiceId)).toEqual([
      expect.objectContaining({
        startDate: "2026-12-10",
        endDate: "2026-12-30",
        reviewedAt: at("2026-12-12"),
      }),
    ]);
  });

  it("adjusts without a new title: a new Experiment starts today, past the limit", async () => {
    const userId = await createTestUser(database.db);
    await updatePracticeSettings(database.db, userId, { timeZone: "UTC", experimentLimit: 1 });
    const practiceId = await habit(userId, {
      on: "2026-11-27",
      days: 14,
      weekdays: [1, 2, 3, 4, 5],
    });

    expect(
      await review(userId, practiceId, { outcome: "adjusted", weekdays: [6, 7], note: "Weekends" })
    ).toEqual({ ok: true, outcome: "adjusted", waitingForRiskCheck: false });
    expect(queue.take()).toEqual([]);
    expect((await getPractice(deps, userId, practiceId))?.state).toBe("experimenting");
    expect(await experimentsOf(practiceId)).toEqual([
      expect.objectContaining({ outcome: "adjusted", reviewNote: "Weekends" }),
      expect.objectContaining({
        startDate: "2026-12-12",
        endDate: "2026-12-25", // the previous length, 14 days
        outcome: null,
        waitingForRiskCheck: false,
      }),
    ]);
    expect(await scheduleOn(deps, userId, practiceId, "2026-12-11")).toEqual([1, 2, 3, 4, 5]);
    expect(await scheduleOn(deps, userId, practiceId, "2026-12-12")).toEqual([6, 7]);
    // Friday belongs to the previous Experiment of the same Adoption: still markable.
    expect(await setHabitDone(deps, userId, practiceId, "2026-12-11", true)).toEqual({ ok: true });
    expect(await activeExperiments(deps, userId)).toHaveLength(1);
  });

  it("adjusts with a new title: the new Experiment waits for the risk check", async () => {
    const userId = await createTestUser(database.db);
    const practiceId = await habit(userId, { on: "2026-12-01", title: "Walk after lunch" });

    expect(
      await review(userId, practiceId, {
        outcome: "adjusted",
        title: "Walk after dinner",
        experimentDays: 10,
      })
    ).toEqual({ ok: true, outcome: "adjusted", waitingForRiskCheck: true });
    expect(queue.take()).toEqual([{ stepId: practiceId, delaySeconds: 0, kind: "risk_check" }]);
    expect(await getPractice(deps, userId, practiceId)).toMatchObject({
      title: "Walk after dinner",
      riskCheck: { status: "pending" },
      weekdays: EVERY_DAY,
    });
    expect(await experimentProgress(deps, userId, practiceId)).toMatchObject({
      waitingForRiskCheck: true,
      day: 0,
    });
    expect(await setHabitDone(deps, userId, practiceId, "2026-12-12", true)).toEqual({
      ok: false,
      reason: "waiting_for_risk_check",
    });
    expect((await todayView(deps, userId, 0)).habits).toEqual([]);
    expect(await review(userId, practiceId, { outcome: "dropped" })).toEqual({
      ok: false,
      reason: "not_in_experiment",
    });

    // The check runs the next day and finds Low: the Experiment starts then.
    clock.set(at("2026-12-13"));
    model.script("assess_practice_risk", { output: { risk_level: "low", risk_uncertain: false } });
    await runRiskCheck(gateway, practiceId);
    expect((await experimentsOf(practiceId)).at(-1)).toEqual(
      expect.objectContaining({
        startDate: "2026-12-13",
        endDate: "2026-12-22",
        waitingForRiskCheck: false,
      })
    );
    expect((await todayView(deps, userId, 0)).habits).toEqual([
      expect.objectContaining({ id: practiceId, experiment: { day: 1, length: 10 } }),
    ]);
  });

  it("makes the Habit inactive when the new title turns out High", async () => {
    const userId = await createTestUser(database.db);
    const practiceId = await habit(userId, { on: "2026-12-01" });
    await review(userId, practiceId, { outcome: "adjusted", title: "Stop my medication" });

    model.script("assess_practice_risk", { output: { risk_level: "high", risk_uncertain: false } });
    await runRiskCheck(gateway, practiceId);
    expect((await getPractice(deps, userId, practiceId))?.state).toBe("inactive");
    expect(await experimentsOf(practiceId)).toEqual([
      expect.objectContaining({ outcome: "adjusted" }),
    ]);
    expect(await activeExperiments(deps, userId)).toEqual([]);
  });

  it("starts the new Experiment when the check is skipped, as it can't run", async () => {
    const userId = await createTestUser(database.db);
    await updateSettings(database.db, userId, { aiEnabled: false, preferredLanguage: "en" });
    const practiceId = await habit(userId, { on: "2026-12-01" });
    await review(userId, practiceId, { outcome: "adjusted", title: "A new wording" });
    await runRiskCheck(gateway, practiceId);
    expect((await getPractice(deps, userId, practiceId))?.riskCheck.status).toBe("skipped");
    expect(
      await database.db.$count(
        experiments,
        and(
          eq(experiments.practiceId, practiceId),
          isNull(experiments.reviewedAt),
          eq(experiments.waitingForRiskCheck, false)
        )
      )
    ).toBe(1);
  });

  it("refuses an adjustment with no day, an empty title or a bad length", async () => {
    const userId = await createTestUser(database.db);
    const practiceId = await habit(userId);
    expect(await review(userId, practiceId, { outcome: "adjusted", weekdays: [9] })).toEqual({
      ok: false,
      reason: "schedule_empty",
    });
    expect(await review(userId, practiceId, { outcome: "adjusted", title: "  " })).toEqual({
      ok: false,
      reason: "title_empty",
    });
    expect(await review(userId, practiceId, { outcome: "adjusted", experimentDays: 61 })).toEqual({
      ok: false,
      reason: "invalid_length",
    });
    expect((await experimentsOf(practiceId))[0]?.outcome).toBeNull();
  });

  it("stops an Established Habit, and puts an inactive one back to adopt again", async () => {
    const userId = await createTestUser(database.db);
    const practiceId = await habit(userId, { on: "2026-11-01", weekdays: [1, 2, 3, 4, 5] });
    expect(await stopHabit(deps, userId, practiceId)).toEqual({
      ok: false,
      reason: "not_established",
    });
    await review(userId, practiceId, { outcome: "integrated" });
    expect(await stopHabit(deps, userId, practiceId)).toEqual({ ok: true });
    expect((await getPractice(deps, userId, practiceId))?.state).toBe("inactive");

    expect(await requeuePractice(deps, userId, practiceId)).toEqual({ ok: true });
    expect(await requeuePractice(deps, userId, practiceId)).toEqual({
      ok: false,
      reason: "not_inactive",
    });
    expect((await getPractice(deps, userId, practiceId))?.state).toBe("queued");

    // Editing it in the queue leaves its past days' schedule alone.
    await editPractice(deps, userId, practiceId, {
      kind: "habit",
      title: (await getPractice(deps, userId, practiceId))?.title ?? "",
      weekdays: [6],
    });
    expect(await scheduleOn(deps, userId, practiceId, "2026-11-02")).toEqual([1, 2, 3, 4, 5]);

    // Adopting it again goes through the checks: here, the limit.
    await updatePracticeSettings(database.db, userId, { timeZone: "UTC", experimentLimit: 1 });
    const other = await habit(userId);
    expect(
      await adoptPractice(deps, userId, practiceId, {
        acknowledgedElevated: false,
        acknowledgedNotSupported: false,
      })
    ).toEqual({ ok: false, reason: "limit_reached" });
    await review(userId, other, { outcome: "dropped" });
    expect(
      await adoptPractice(deps, userId, practiceId, {
        acknowledgedElevated: false,
        acknowledgedNotSupported: false,
      })
    ).toEqual({ ok: true, experiment: { startDate: "2026-12-12", endDate: "2027-01-01" } });
    // A new Adoption: days before it can't be marked.
    expect(await setHabitDone(deps, userId, practiceId, "2026-12-11", true)).toEqual({
      ok: false,
      reason: "before_start",
    });
  });

  it("gives an Established Habit's record over its last 30 scheduled days", async () => {
    const userId = await createTestUser(database.db);
    const practiceId = await habit(userId, { on: "2026-11-02", weekdays: [1, 3, 5] });
    await review(userId, practiceId, { outcome: "integrated" });
    await markOn(userId, practiceId, "2026-12-11");
    await markOn(userId, practiceId, "2026-12-09");
    // From Monday 2 November to Saturday 12 December: 18 Mondays, Wednesdays and Fridays.
    expect(await recentRecord(deps, userId, practiceId)).toEqual({
      scheduledDays: 18,
      doneDays: 2,
    });
    clock.set(at("2027-02-01"));
    expect((await recentRecord(deps, userId, practiceId))?.scheduledDays).toBe(30);
  });

  it("never lets another user see or change an Experiment", async () => {
    const owner = await createTestUser(database.db);
    const other = await createTestUser(database.db);
    const practiceId = await habit(owner);
    expect(await experimentProgress(deps, other, practiceId)).toBeNull();
    expect(await recentRecord(deps, other, practiceId)).toBeNull();
    expect(await review(other, practiceId, { outcome: "dropped" })).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await stopHabit(deps, other, practiceId)).toEqual({ ok: false, reason: "not_found" });
    expect(await requeuePractice(deps, other, practiceId)).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect((await getPractice(deps, owner, practiceId))?.state).toBe("experimenting");
  });
});
