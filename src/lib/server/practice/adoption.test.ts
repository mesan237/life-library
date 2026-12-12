import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { detectTimeZone, getPracticeSettings, updatePracticeSettings } from "../account";
import { evaluations, experiments, practices } from "../db/schema";
import { captureText, saveClaims, type LibraryDependencies } from "../library";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import { createTestUser } from "../testing/users";
import {
  activeExperiments,
  adoptPractice,
  createPractice,
  currentExperiment,
  getPractice,
  type AdoptInput,
  type PracticeDependencies,
} from "./index";

const ACK = { acknowledgedElevated: true, acknowledgedNotSupported: true } as const;
const NO_ACK = { acknowledgedElevated: false, acknowledgedNotSupported: false } as const;

describe("practice: Adoption, time zone and the Experiment limit", () => {
  let database: TestDatabase;
  let clock: FakeClock;
  let deps: PracticeDependencies;
  let library: LibraryDependencies;

  beforeAll(async () => {
    database = await createTestDatabase();
    clock = createFakeClock();
    deps = { db: database.db, clock };
    library = { db: database.db, clock };
  });

  beforeEach(() => {
    clock.set(new Date("2026-12-12T15:00:00Z"));
  });

  afterAll(async () => {
    await database.close();
  });

  /** A queued Practice whose wording check completed at `level` (ticket 02 tests the check itself). */
  async function practiceOf(
    userId: string,
    options: {
      kind?: "habit" | "action";
      level?: "low" | "elevated" | "high" | null;
      discoveryId?: string;
    } = {}
  ) {
    const result = await createPractice(deps, userId, {
      kind: options.kind ?? "habit",
      title: `Practice ${randomUUID().slice(0, 8)}`,
      weekdays: [1, 2, 3, 4, 5, 6, 7],
      discoveryId: options.discoveryId,
    });
    if (!result.ok) throw new Error(result.reason);
    const level = options.level === undefined ? "low" : options.level;
    if (level)
      await database.db
        .update(practices)
        .set({ riskCheckStatus: "completed", riskCheckLevel: level })
        .where(eq(practices.id, result.practiceId));
    return result.practiceId;
  }

  const adopt = (userId: string, practiceId: string, input: Partial<AdoptInput> = {}) =>
    adoptPractice(deps, userId, practiceId, { ...NO_ACK, ...input });

  it("opens an Action, and starts a 21-day Experiment for a Habit", async () => {
    const userId = await createTestUser(database.db);
    const action = await practiceOf(userId, { kind: "action" });
    expect(await adopt(userId, action)).toEqual({ ok: true, experiment: null });
    expect((await getPractice(deps, userId, action))?.state).toBe("open");

    const habit = await practiceOf(userId);
    expect(await adopt(userId, habit)).toEqual({
      ok: true,
      experiment: { startDate: "2026-12-12", endDate: "2027-01-01" },
    });
    expect((await getPractice(deps, userId, habit))?.state).toBe("experimenting");
    expect(await currentExperiment(deps, userId, habit)).toEqual({
      startDate: "2026-12-12",
      endDate: "2027-01-01",
    });
    expect(await adopt(userId, habit)).toEqual({ ok: false, reason: "not_queued" });
  });

  it("starts the Experiment on the user's local date", async () => {
    const toronto = await createTestUser(database.db);
    await updatePracticeSettings(database.db, toronto, {
      timeZone: "America/Toronto",
      experimentLimit: 3,
    });
    // 04:30 UTC on 12 December is still 11 December, 23:30, in Toronto.
    clock.set(new Date("2026-12-12T04:30:00Z"));
    const early = await adopt(toronto, await practiceOf(toronto), { experimentDays: 7 });
    expect(early).toEqual({
      ok: true,
      experiment: { startDate: "2026-12-11", endDate: "2026-12-17" },
    });

    const douala = await createTestUser(database.db);
    await updatePracticeSettings(database.db, douala, {
      timeZone: "Africa/Douala",
      experimentLimit: 3,
    });
    // 23:30 UTC on 11 December is already 12 December, 00:30, in Douala.
    clock.set(new Date("2026-12-11T23:30:00Z"));
    const late = await adopt(douala, await practiceOf(douala), { experimentDays: 60 });
    expect(late).toEqual({
      ok: true,
      experiment: { startDate: "2026-12-12", endDate: "2027-02-09" },
    });

    // No zone yet: UTC.
    const unknown = await createTestUser(database.db);
    const utc = await adopt(unknown, await practiceOf(unknown));
    expect(utc.ok && utc.experiment?.startDate).toBe("2026-12-11");
  });

  it("refuses an Experiment length outside 7 to 60 days", async () => {
    const userId = await createTestUser(database.db);
    for (const days of [6, 61, 7.5, Number.NaN]) {
      const practiceId = await practiceOf(userId);
      expect(await adopt(userId, practiceId, { experimentDays: days })).toEqual({
        ok: false,
        reason: "invalid_length",
      });
      expect((await getPractice(deps, userId, practiceId))?.state).toBe("queued");
    }
  });

  it("blocks High risk, from the wording or from the Claims", async () => {
    const userId = await createTestUser(database.db);
    const worded = await practiceOf(userId, { level: "high" });
    expect(await adopt(userId, worded, ACK)).toEqual({ ok: false, reason: "high_risk" });

    const captured = await captureText(library, userId, {
      text: "Stop your medication.",
      idempotencyKey: randomUUID(),
    });
    if (!captured.ok || !captured.discoveryId) throw new Error("capture failed");
    await saveClaims(library, userId, captured.discoveryId, {
      language: "en",
      claims: [{ text: "Stopping medication is safe", riskLevel: "high" }],
    });
    const fromClaims = await practiceOf(userId, { discoveryId: captured.discoveryId });
    expect(await adopt(userId, fromClaims, ACK)).toEqual({ ok: false, reason: "high_risk" });
    expect((await getPractice(deps, userId, fromClaims))?.state).toBe("queued");
  });

  it("needs the Elevated acknowledgment, including while the check hasn't completed", async () => {
    const userId = await createTestUser(database.db);
    for (const level of ["elevated", null] as const) {
      const practiceId = await practiceOf(userId, { level });
      expect(await adopt(userId, practiceId)).toEqual({
        ok: false,
        reason: "acknowledgment_required",
        missing: ["elevated"],
      });
      expect((await adopt(userId, practiceId, { acknowledgedElevated: true })).ok).toBe(true);
    }
  });

  it("needs the acknowledgment when a Claim's latest Verdict is Not supported", async () => {
    const userId = await createTestUser(database.db);
    const captured = await captureText(library, userId, {
      text: "Cold showers boost immunity.",
      idempotencyKey: randomUUID(),
    });
    if (!captured.ok || !captured.discoveryId) throw new Error("capture failed");
    const [claimId] =
      (await saveClaims(library, userId, captured.discoveryId, {
        language: "en",
        claims: [{ text: "Cold showers boost immunity", riskLevel: "low" }],
      })) ?? [];
    await database.db.insert(evaluations).values({
      id: randomUUID(),
      userId,
      claimId: claimId ?? "",
      status: "completed",
      verdict: "not_supported",
      explanation: "No effect found",
      queries: [],
      model: "anthropic:claude-haiku-5-5",
      nextAttemptAt: clock.now(),
      createdAt: clock.now(),
      updatedAt: clock.now(),
      completedAt: clock.now(),
    });
    const practiceId = await practiceOf(userId, { discoveryId: captured.discoveryId });
    expect(await adopt(userId, practiceId)).toEqual({
      ok: false,
      reason: "acknowledgment_required",
      missing: ["not_supported"],
    });
    expect((await adopt(userId, practiceId, { acknowledgedNotSupported: true })).ok).toBe(true);
  });

  it("enforces the limit: review due counts, Established Habits and Actions don't", async () => {
    const userId = await createTestUser(database.db);
    await updatePracticeSettings(database.db, userId, { timeZone: "UTC", experimentLimit: 2 });
    const first = await practiceOf(userId);
    const second = await practiceOf(userId);
    const third = await practiceOf(userId);
    expect((await adopt(userId, first, { experimentDays: 7 })).ok).toBe(true);
    expect((await adopt(userId, second)).ok).toBe(true);
    expect(await adopt(userId, third)).toEqual({ ok: false, reason: "limit_reached" });

    // Actions never count.
    expect((await adopt(userId, await practiceOf(userId, { kind: "action" }))).ok).toBe(true);

    // The first Experiment ends: review due still counts.
    clock.set(new Date("2026-12-25T12:00:00Z"));
    expect(await adopt(userId, third)).toEqual({ ok: false, reason: "limit_reached" });

    // Once reviewed and Established (ticket 05 does this), it no longer counts.
    await database.db
      .update(experiments)
      .set({ outcome: "integrated", reviewedAt: clock.now() })
      .where(eq(experiments.practiceId, first));
    await database.db
      .update(practices)
      .set({ state: "established" })
      .where(eq(practices.id, first));
    expect((await adopt(userId, third)).ok).toBe(true);
    expect((await activeExperiments(deps, userId)).map((e) => e.practiceId).sort()).toEqual(
      [second, third].sort()
    );
  });

  it("ends nothing when the limit is lowered (P50)", async () => {
    const userId = await createTestUser(database.db);
    const a = await practiceOf(userId);
    const b = await practiceOf(userId);
    await adopt(userId, a);
    await adopt(userId, b);
    expect(
      await updatePracticeSettings(database.db, userId, { timeZone: "UTC", experimentLimit: 1 })
    ).toEqual({ ok: true });
    expect(await activeExperiments(deps, userId)).toHaveLength(2);
    expect((await getPractice(deps, userId, a))?.state).toBe("experimenting");
    expect(await adopt(userId, await practiceOf(userId))).toEqual({
      ok: false,
      reason: "limit_reached",
    });
  });

  it("lets exactly one of two Adoptions at once through at limit − 1", async () => {
    const userId = await createTestUser(database.db);
    await adopt(userId, await practiceOf(userId));
    await adopt(userId, await practiceOf(userId));
    const [x, y] = [await practiceOf(userId), await practiceOf(userId)];
    const results = await Promise.all([adopt(userId, x), adopt(userId, y)]);
    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok)).toEqual([
      { ok: false, reason: "limit_reached" },
    ]);
    expect(await activeExperiments(deps, userId)).toHaveLength(3);
  });

  it("stores the detected time zone once and never over a chosen one", async () => {
    const userId = await createTestUser(database.db);
    expect(await getPracticeSettings(database.db, userId)).toEqual({
      timeZone: null,
      timeZoneChosen: false,
      experimentLimit: 3,
      reminderTime: null,
    });
    expect(await detectTimeZone(database.db, userId, "Not/AZone")).toBe(false);
    expect(await detectTimeZone(database.db, userId, "Africa/Douala")).toBe(true);
    expect(await detectTimeZone(database.db, userId, "Europe/Paris")).toBe(false);
    expect((await getPracticeSettings(database.db, userId))?.timeZone).toBe("Africa/Douala");

    const chooser = await createTestUser(database.db);
    await updatePracticeSettings(database.db, chooser, {
      timeZone: "America/Toronto",
      experimentLimit: 5,
    });
    expect(await detectTimeZone(database.db, chooser, "Europe/Paris")).toBe(false);
    expect(await getPracticeSettings(database.db, chooser)).toEqual({
      timeZone: "America/Toronto",
      timeZoneChosen: true,
      experimentLimit: 5,
      reminderTime: null,
    });
  });

  it("validates the settings", async () => {
    const userId = await createTestUser(database.db);
    const save = (timeZone: string, experimentLimit: number) =>
      updatePracticeSettings(database.db, userId, { timeZone, experimentLimit });
    expect(await save("Mars/Olympus", 3)).toEqual({ ok: false, reason: "time_zone_invalid" });
    expect(await save("UTC", 0)).toEqual({ ok: false, reason: "limit_invalid" });
    expect(await save("UTC", 11)).toEqual({ ok: false, reason: "limit_invalid" });
    expect(await save("UTC", 2.5)).toEqual({ ok: false, reason: "limit_invalid" });
    expect(await save("UTC", 10)).toEqual({ ok: true });
    expect(await save("UTC", 1)).toEqual({ ok: true });
  });

  it("keeps every user to their own Practices and Experiments", async () => {
    const userA = await createTestUser(database.db);
    const userB = await createTestUser(database.db);
    const practiceA = await practiceOf(userA);
    expect(await adopt(userB, practiceA, ACK)).toEqual({ ok: false, reason: "not_found" });
    await adopt(userA, practiceA);
    expect(await activeExperiments(deps, userB)).toEqual([]);
    expect(await currentExperiment(deps, userB, practiceA)).toBeNull();
    // User A's Experiments don't count toward user B's limit.
    await updatePracticeSettings(database.db, userB, { timeZone: "UTC", experimentLimit: 1 });
    expect((await adopt(userB, await practiceOf(userB))).ok).toBe(true);
  });
});
