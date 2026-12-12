import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { captureText, deleteDiscovery, type LibraryDependencies } from "../library";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import { createTestUser } from "../testing/users";
import { practices } from "../db/schema";
import {
  createPractice,
  deletePractice,
  editPractice,
  EVERY_DAY,
  getPractice,
  listPractices,
  practicesOfDiscovery,
  scheduleOn,
  type CreatePracticeInput,
  type PracticeDependencies,
} from "./index";
import { and, eq } from "drizzle-orm";

describe("practice: Practices and the Adoption Queue", () => {
  let database: TestDatabase;
  let clock: FakeClock;
  let deps: PracticeDependencies;
  let library: LibraryDependencies;

  beforeAll(async () => {
    database = await createTestDatabase();
    clock = createFakeClock(new Date("2026-12-12T09:00:00Z"));
    deps = { db: database.db, clock };
    library = { db: database.db, clock };
  });

  afterAll(async () => {
    await database.close();
  });

  async function discoveryOf(userId: string) {
    const captured = await captureText(library, userId, {
      text: "Magnesium in the evening may help sleep.",
      idempotencyKey: randomUUID(),
    });
    if (!captured.ok || !captured.discoveryId) throw new Error("capture failed");
    return captured.discoveryId;
  }

  async function create(userId: string, input: Partial<CreatePracticeInput> = {}) {
    clock.advance(60_000);
    const result = await createPractice(deps, userId, {
      kind: "habit",
      title: "Read ten pages before bed",
      weekdays: [...EVERY_DAY],
      ...input,
    });
    if (!result.ok) throw new Error(result.reason);
    return result.practiceId;
  }

  it("creates a Habit on its own, queued, with its schedule and why", async () => {
    const userId = await createTestUser(database.db);
    const result = await createPractice(deps, userId, {
      kind: "habit",
      title: "  Walk   after lunch ",
      why: "  I feel sluggish at 3 pm.\nWalking helps. ",
      weekdays: [5, 1, 3, 3],
    });
    if (!result.ok) throw new Error(result.reason);
    expect(await getPractice(deps, userId, result.practiceId)).toMatchObject({
      kind: "habit",
      title: "Walk after lunch",
      why: "I feel sluggish at 3 pm.\nWalking helps.",
      state: "queued",
      discoveryId: null,
      discoveryDeleted: false,
      weekdays: [1, 3, 5],
    });
  });

  it("creates an Action from a Discovery, without a schedule", async () => {
    const userId = await createTestUser(database.db);
    const discoveryId = await discoveryOf(userId);
    const practiceId = await create(userId, {
      kind: "action",
      title: "Buy blackout curtains",
      weekdays: [1, 2],
      discoveryId,
    });
    expect(await getPractice(deps, userId, practiceId)).toMatchObject({
      kind: "action",
      state: "queued",
      discoveryId,
      weekdays: null,
      why: null,
    });
    expect(await practicesOfDiscovery(deps, userId, discoveryId)).toEqual([
      { id: practiceId, kind: "action", title: "Buy blackout curtains", state: "queued" },
    ]);
  });

  it("refuses invalid input with a reason", async () => {
    const userId = await createTestUser(database.db);
    const base = { kind: "habit", title: "Stretch", weekdays: [1] };
    const reasonFor = async (input: CreatePracticeInput) => {
      const result = await createPractice(deps, userId, input);
      return result.ok ? "ok" : result.reason;
    };
    expect(await reasonFor({ ...base, kind: "chore" })).toBe("kind_invalid");
    expect(await reasonFor({ ...base, title: "   " })).toBe("title_empty");
    expect(await reasonFor({ ...base, title: "é".repeat(120) })).toBe("ok");
    expect(await reasonFor({ ...base, title: "é".repeat(121) })).toBe("title_too_long");
    expect(await reasonFor({ ...base, why: "x".repeat(1_001) })).toBe("why_too_long");
    expect(await reasonFor({ ...base, weekdays: [] })).toBe("schedule_empty");
    expect(await reasonFor({ ...base, weekdays: [0, 8, 2.5] })).toBe("schedule_empty");
    expect(await reasonFor({ ...base, weekdays: undefined })).toBe("schedule_empty");
    expect(await reasonFor({ ...base, discoveryId: randomUUID() })).toBe("discovery_not_found");
  });

  it("edits a queued Practice, including switching between Habit and Action", async () => {
    const userId = await createTestUser(database.db);
    const practiceId = await create(userId);
    expect(
      await editPractice(deps, userId, practiceId, {
        kind: "habit",
        title: "Read twenty pages",
        why: "More books this year",
        weekdays: [6, 7],
      })
    ).toEqual({ ok: true });
    expect(await getPractice(deps, userId, practiceId)).toMatchObject({
      title: "Read twenty pages",
      why: "More books this year",
      weekdays: [6, 7],
    });

    expect(
      await editPractice(deps, userId, practiceId, { kind: "action", title: "Join the library" })
    ).toEqual({ ok: true });
    expect(await getPractice(deps, userId, practiceId)).toMatchObject({
      kind: "action",
      why: null,
      weekdays: null,
    });

    expect(
      await editPractice(deps, userId, practiceId, { kind: "habit", title: "Read", weekdays: [] })
    ).toEqual({ ok: false, reason: "schedule_empty" });
  });

  it("refuses to edit a Practice that is no longer queued", async () => {
    const userId = await createTestUser(database.db);
    const practiceId = await create(userId);
    // Adoption arrives in ticket 03; set the state directly here.
    await database.db
      .update(practices)
      .set({ state: "experimenting" })
      .where(eq(practices.id, practiceId));
    expect(
      await editPractice(deps, userId, practiceId, {
        kind: "habit",
        title: "Something else",
        weekdays: [1],
      })
    ).toEqual({ ok: false, reason: "not_queued" });
    expect((await getPractice(deps, userId, practiceId))?.title).toBe("Read ten pages before bed");
  });

  it("deletes a Practice with its schedule", async () => {
    const userId = await createTestUser(database.db);
    const practiceId = await create(userId);
    expect(await deletePractice(deps, userId, practiceId)).toBe(true);
    expect(await getPractice(deps, userId, practiceId)).toBeNull();
    expect(await scheduleOn(deps, userId, practiceId, "2026-12-12")).toBeNull();
    expect(await deletePractice(deps, userId, practiceId)).toBe(false);
  });

  it("keeps Practices when their Discovery is deleted, with the link removed (P29)", async () => {
    const userId = await createTestUser(database.db);
    const discoveryId = await discoveryOf(userId);
    const practiceId = await create(userId, { discoveryId });
    expect(await deleteDiscovery(library, userId, discoveryId)).toBe(true);
    expect(await getPractice(deps, userId, practiceId)).toMatchObject({
      discoveryId: null,
      discoveryDeleted: true,
      state: "queued",
      title: "Read ten pages before bed",
    });
    const [row] = await database.db
      .select({ userId: practices.userId })
      .from(practices)
      .where(eq(practices.id, practiceId));
    expect(row?.userId).toBe(userId);
  });

  it("lists Practices in the Practices page sections", async () => {
    const userId = await createTestUser(database.db);
    const queuedOld = await create(userId, { title: "Old idea" });
    const queuedNew = await create(userId, { title: "New idea" });
    const trying = await create(userId, { title: "Trying" });
    const kept = await create(userId, { title: "Kept" });
    const dropped = await create(userId, { title: "Dropped" });
    const open = await create(userId, { kind: "action", title: "Open" });
    const done = await create(userId, { kind: "action", title: "Done" });
    const setState = (
      id: string,
      state: "experimenting" | "established" | "inactive" | "open" | "done"
    ) => database.db.update(practices).set({ state }).where(eq(practices.id, id));
    await setState(trying, "experimenting");
    await setState(kept, "established");
    await setState(dropped, "inactive");
    await setState(done, "done");
    await setState(open, "open");

    const sections = await listPractices(deps, userId);
    const ids = (list: Array<{ id: string }>) => list.map((p) => p.id);
    expect(ids(sections.queue)).toEqual([queuedNew, queuedOld]);
    expect(ids(sections.experimenting)).toEqual([trying]);
    expect(ids(sections.established)).toEqual([kept]);
    expect(ids(sections.actions)).toEqual([open, done]);
    expect(ids(sections.inactive)).toEqual([dropped]);
    expect(sections.queue[0]?.weekdays).toEqual([...EVERY_DAY]);
  });

  it("finds the schedule in force on a date from dated versions", async () => {
    const userId = await createTestUser(database.db);
    const practiceId = await create(userId, { weekdays: [1, 2, 3, 4, 5] });
    // Schedule changes after Adoption arrive in ticket 04; add a version directly here.
    const { practiceSchedules } = await import("../db/schema");
    await database.db.insert(practiceSchedules).values({
      id: randomUUID(),
      userId,
      practiceId,
      weekdays: [6, 7],
      validFrom: "2026-12-20",
      createdAt: clock.now(),
    });
    expect(await scheduleOn(deps, userId, practiceId, "2026-12-01")).toEqual([1, 2, 3, 4, 5]);
    expect(await scheduleOn(deps, userId, practiceId, "2026-12-19")).toEqual([1, 2, 3, 4, 5]);
    expect(await scheduleOn(deps, userId, practiceId, "2026-12-20")).toEqual([6, 7]);
    expect(await scheduleOn(deps, userId, practiceId, "2027-03-01")).toEqual([6, 7]);
    expect((await getPractice(deps, userId, practiceId))?.weekdays).toEqual([6, 7]);
  });

  it("keeps every user to their own Practices", async () => {
    const userA = await createTestUser(database.db);
    const userB = await createTestUser(database.db);
    const discoveryA = await discoveryOf(userA);
    const practiceA = await create(userA, { discoveryId: discoveryA });

    expect(await getPractice(deps, userB, practiceA)).toBeNull();
    expect(await listPractices(deps, userB)).toEqual({
      queue: [],
      experimenting: [],
      established: [],
      actions: [],
      inactive: [],
    });
    expect(await practicesOfDiscovery(deps, userB, discoveryA)).toEqual([]);
    expect(await scheduleOn(deps, userB, practiceA, "2026-12-12")).toBeNull();
    expect(
      await editPractice(deps, userB, practiceA, { kind: "habit", title: "Mine", weekdays: [1] })
    ).toEqual({ ok: false, reason: "not_found" });
    expect(await deletePractice(deps, userB, practiceA)).toBe(false);
    expect(
      await createPractice(deps, userB, { kind: "action", title: "Steal", discoveryId: discoveryA })
    ).toEqual({ ok: false, reason: "discovery_not_found" });
    expect(
      await database.db.$count(
        practices,
        and(eq(practices.userId, userA), eq(practices.id, practiceA))
      )
    ).toBe(1);
  });
});
