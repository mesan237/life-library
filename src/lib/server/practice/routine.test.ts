import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { updatePracticeSettings } from "../account";
import { practices } from "../db/schema";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import { createTestUser as createUser } from "../testing/users";
import {
  adoptPractice,
  createPractice,
  createRoutine,
  deleteRoutine,
  editPractice,
  getPractice,
  listRoutines,
  moveInRoutine,
  moveRoutine,
  renameRoutine,
  setRoutine,
  todayView,
  type PracticeDependencies,
} from "./index";

const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

describe("practice: Routines", () => {
  let database: TestDatabase;
  let clock: FakeClock;
  let deps: PracticeDependencies;

  beforeAll(async () => {
    database = await createTestDatabase();
    clock = createFakeClock();
    deps = { db: database.db, clock };
  });

  beforeEach(() => {
    // Saturday 12 December 2026.
    clock.set(new Date("2026-12-12T12:00:00Z"));
  });

  afterAll(async () => {
    await database.close();
  });

  /** A user who may run up to 10 Experiments at once. */
  async function createTestUser(db: typeof database.db) {
    const userId = await createUser(db);
    await updatePracticeSettings(db, userId, { timeZone: "UTC", experimentLimit: 10 });
    return userId;
  }

  async function practice(
    userId: string,
    title: string,
    {
      kind = "habit",
      weekdays = EVERY_DAY,
      adopt = true,
    }: {
      kind?: "habit" | "action";
      weekdays?: number[];
      adopt?: boolean;
    } = {}
  ) {
    clock.advance(1_000); // Distinct creation times.
    const created = await createPractice(deps, userId, { kind, title, weekdays });
    if (!created.ok) throw new Error(created.reason);
    await database.db
      .update(practices)
      .set({ riskCheckStatus: "completed", riskCheckLevel: "low" })
      .where(eq(practices.id, created.practiceId));
    if (adopt) {
      const adopted = await adoptPractice(deps, userId, created.practiceId, {
        acknowledgedElevated: false,
        acknowledgedNotSupported: false,
      });
      if (!adopted.ok) throw new Error(adopted.reason);
    }
    return created.practiceId;
  }

  async function routine(userId: string, name: string) {
    const created = await createRoutine(deps, userId, name);
    if (!created.ok) throw new Error(created.reason);
    return created.routineId;
  }

  const names = async (userId: string) => (await listRoutines(deps, userId)).map((r) => r.name);

  it("keeps Routines in order, moves them up and down, and renames them", async () => {
    const userId = await createTestUser(database.db);
    const morning = await routine(userId, "  Morning  ");
    await routine(userId, "Lunch");
    const evening = await routine(userId, "Evening");
    expect(await names(userId)).toEqual(["Morning", "Lunch", "Evening"]);

    expect(await moveRoutine(deps, userId, evening, "up")).toEqual({ ok: true });
    expect(await names(userId)).toEqual(["Morning", "Evening", "Lunch"]);
    expect(await moveRoutine(deps, userId, morning, "up")).toEqual({ ok: true });
    expect(await moveRoutine(deps, userId, morning, "down")).toEqual({ ok: true });
    expect(await names(userId)).toEqual(["Evening", "Morning", "Lunch"]);

    expect(await renameRoutine(deps, userId, evening, "Wind-down")).toEqual({ ok: true });
    expect(await names(userId)).toEqual(["Wind-down", "Morning", "Lunch"]);
    expect(await renameRoutine(deps, userId, evening, " ")).toEqual({
      ok: false,
      reason: "name_empty",
    });
    expect(await createRoutine(deps, userId, "é".repeat(61))).toEqual({
      ok: false,
      reason: "name_too_long",
    });
    expect((await createRoutine(deps, userId, "é".repeat(60))).ok).toBe(true);
  });

  it("puts a Habit in one Routine at most, in order, and takes it out", async () => {
    const userId = await createTestUser(database.db);
    const morning = await routine(userId, "Morning");
    const evening = await routine(userId, "Evening");
    const water = await practice(userId, "Drink water");
    const stretch = await practice(userId, "Stretch");
    const read = await practice(userId, "Read");

    await setRoutine(deps, userId, water, morning);
    await setRoutine(deps, userId, stretch, morning);
    await setRoutine(deps, userId, read, morning);
    const habitsOf = async (name: string) =>
      (await listRoutines(deps, userId))
        .find((r) => r.name === name)
        ?.habits.map((habit) => habit.title);
    expect(await habitsOf("Morning")).toEqual(["Drink water", "Stretch", "Read"]);

    expect(await moveInRoutine(deps, userId, read, "up")).toEqual({ ok: true });
    expect(await moveInRoutine(deps, userId, water, "up")).toEqual({ ok: true });
    expect(await habitsOf("Morning")).toEqual(["Drink water", "Read", "Stretch"]);

    // Moving it to another Routine takes it out of the first.
    expect(await setRoutine(deps, userId, water, evening)).toEqual({ ok: true });
    expect(await habitsOf("Morning")).toEqual(["Read", "Stretch"]);
    expect(await habitsOf("Evening")).toEqual(["Drink water"]);
    expect((await getPractice(deps, userId, water))?.routineId).toBe(evening);

    expect(await setRoutine(deps, userId, water, null)).toEqual({ ok: true });
    expect(await habitsOf("Evening")).toEqual([]);
    expect(await moveInRoutine(deps, userId, water, "up")).toEqual({
      ok: false,
      reason: "not_in_routine",
    });

    const action = await practice(userId, "Call the dentist", { kind: "action" });
    expect(await setRoutine(deps, userId, action, morning)).toEqual({
      ok: false,
      reason: "not_habit",
    });
    expect(await setRoutine(deps, userId, water, randomUUID())).toEqual({
      ok: false,
      reason: "routine_not_found",
    });
  });

  it("keeps the Habits when their Routine is deleted", async () => {
    const userId = await createTestUser(database.db);
    const morning = await routine(userId, "Morning");
    const water = await practice(userId, "Drink water");
    await setRoutine(deps, userId, water, morning);

    expect(await deleteRoutine(deps, userId, morning)).toBe(true);
    expect(await deleteRoutine(deps, userId, morning)).toBe(false);
    expect(await listRoutines(deps, userId)).toEqual([]);
    const habit = await getPractice(deps, userId, water);
    expect(habit).toMatchObject({ routineId: null, state: "experimenting" });
    expect((await todayView(deps, userId, 0)).habits).toEqual([
      expect.objectContaining({ id: water, routine: null }),
    ]);
  });

  it("takes a queued Habit out of its Routine when it becomes an Action", async () => {
    const userId = await createTestUser(database.db);
    const morning = await routine(userId, "Morning");
    const later = await practice(userId, "Plan the week", { adopt: false });
    await setRoutine(deps, userId, later, morning);
    await editPractice(deps, userId, later, { kind: "action", title: "Plan the week" });
    expect((await getPractice(deps, userId, later))?.routineId).toBeNull();
  });

  it("groups Today's Habits by Routine in order, each keeping its own schedule", async () => {
    const userId = await createTestUser(database.db);
    const morning = await routine(userId, "Morning");
    const evening = await routine(userId, "Evening");
    const water = await practice(userId, "Drink water");
    const commute = await practice(userId, "Walk to work", { weekdays: [1, 2, 3, 4, 5] });
    const stretch = await practice(userId, "Stretch");
    const read = await practice(userId, "Read");
    const loose = await practice(userId, "Call a friend");
    const waiting = await practice(userId, "Meditate", { adopt: false });
    await setRoutine(deps, userId, stretch, morning);
    await setRoutine(deps, userId, commute, morning);
    await setRoutine(deps, userId, water, morning);
    await setRoutine(deps, userId, read, evening);
    await setRoutine(deps, userId, waiting, evening);

    const shown = async () =>
      (await todayView(deps, userId, 0)).habits.map((habit) => [
        habit.routine?.name ?? null,
        habit.title,
      ]);
    // Saturday: the weekday Habit isn't scheduled; the queued one isn't adopted.
    expect(await shown()).toEqual([
      ["Morning", "Stretch"],
      ["Morning", "Drink water"],
      ["Evening", "Read"],
      [null, "Call a friend"],
    ]);

    await moveRoutine(deps, userId, evening, "up");
    clock.set(new Date("2026-12-14T12:00:00Z")); // Monday
    expect(await shown()).toEqual([
      ["Evening", "Read"],
      ["Morning", "Stretch"],
      ["Morning", "Walk to work"],
      ["Morning", "Drink water"],
      [null, "Call a friend"],
    ]);
    expect(loose).toBeTruthy();
  });

  it("never lets another user see or change a Routine", async () => {
    const owner = await createTestUser(database.db);
    const other = await createTestUser(database.db);
    const morning = await routine(owner, "Morning");
    const water = await practice(owner, "Drink water");
    await setRoutine(deps, owner, water, morning);
    const theirs = await practice(other, "Their Habit");

    expect(await listRoutines(deps, other)).toEqual([]);
    expect(await renameRoutine(deps, other, morning, "Mine")).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await moveRoutine(deps, other, morning, "up")).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await deleteRoutine(deps, other, morning)).toBe(false);
    expect(await setRoutine(deps, other, water, null)).toEqual({ ok: false, reason: "not_found" });
    expect(await setRoutine(deps, other, theirs, morning)).toEqual({
      ok: false,
      reason: "routine_not_found",
    });
    expect(await moveInRoutine(deps, other, water, "up")).toEqual({
      ok: false,
      reason: "not_found",
    });
    expect(await names(owner)).toEqual(["Morning"]);
    expect((await getPractice(deps, owner, water))?.routineId).toBe(morning);
  });
});
