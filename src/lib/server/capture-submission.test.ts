import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { submitCapture, type CaptureFields } from "./capture-submission";
import { listDiscoveries, listSources, type LibraryDependencies } from "./library";
import { createExtractionRun, createSteps } from "./processing";
import { createFakeClock, type FakeClock } from "./testing/fake-clock";
import { createFakeQueue, type FakeQueue } from "./testing/fake-queue";
import { createTestDatabase, type TestDatabase } from "./testing/test-db";
import { createTestUser } from "./testing/users";

// A capture made offline is replayed from the device's queue (ticket 19): through
// the same operation as the Capture form, with the key it was given on the device.
describe("capture submission: form and offline queue", () => {
  let database: TestDatabase;
  let clock: FakeClock;
  let queue: FakeQueue;
  let library: LibraryDependencies;

  beforeAll(async () => {
    database = await createTestDatabase();
    clock = createFakeClock(new Date("2026-12-11T09:00:00Z"));
    queue = createFakeQueue();
    library = {
      db: database.db,
      clock,
      onDiscoveryCreated: (tx, created) => createSteps(tx, created, clock.now()),
      onUrlCaptured: async (tx, created) => {
        await createExtractionRun(tx, created, clock.now());
      },
    };
  });

  beforeEach(() => {
    queue.take();
  });

  afterAll(async () => {
    await database.close();
  });

  const fields = (overrides: Partial<CaptureFields>): CaptureFields => ({
    text: "",
    note: "",
    transcript: "",
    idempotencyKey: randomUUID(),
    sourceId: "",
    sourceName: "",
    sourceKind: "",
    sourceUrl: "",
    ...overrides,
  });
  const submit = (userId: string, input: CaptureFields) =>
    submitCapture({ library, clock, queue }, userId, input);

  it("stores a capture sent three times once, and queues its processing once", async () => {
    const userId = await createTestUser(database.db);
    const queued = fields({ text: "Morning light helps me wake up.", note: "Try it this week." });

    const first = await submit(userId, queued);
    const jobsForFirst = queue.take();
    const replays = [await submit(userId, queued), await submit(userId, queued)];

    const { discoveries } = await listDiscoveries({ db: database.db }, userId, {});
    expect(discoveries.map((d) => d.text)).toEqual(["Morning light helps me wake up."]);
    const location = `/discoveries/${discoveries[0]?.id ?? ""}?captured`;
    expect([first, ...replays]).toEqual(Array(3).fill({ ok: true, location }));
    expect(jobsForFirst.length).toBeGreaterThan(0);
    expect(queue.take()).toEqual([]);
  });

  it("saves a typed Source with the capture", async () => {
    const userId = await createTestUser(database.db);

    const result = await submit(
      userId,
      fields({ text: "Sleep before midnight.", sourceName: "Grandma", sourceKind: "person" })
    );

    expect(result.ok).toBe(true);
    expect((await listSources({ db: database.db }, userId)).map((s) => s.name)).toEqual([
      "Grandma",
    ]);
  });

  it("saves a link as a Source to extract, once however often it is sent", async () => {
    const userId = await createTestUser(database.db);
    const queued = fields({ text: "https://example.org/articles/sleep?utm_source=x" });

    const first = await submit(userId, queued);
    const replay = await submit(userId, queued);

    const sources = await listSources({ db: database.db }, userId);
    expect(sources).toHaveLength(1);
    expect(first).toEqual({ ok: true, location: `/sources/${sources[0]?.id ?? ""}?new` });
    expect(replay.ok).toBe(true);
    expect(queue.take().filter((job) => job.kind === "extraction")).toHaveLength(1);
  });

  it("rejects what the form would reject, with the form's message", async () => {
    const userId = await createTestUser(database.db);

    expect(await submit(userId, fields({ text: "   " }))).toEqual({
      ok: false,
      reason: "text_empty",
      message: "Write something to capture.",
    });
    expect(await submit(userId, fields({ text: "x", idempotencyKey: "not-a-key" }))).toMatchObject({
      ok: false,
      reason: "invalid_key",
    });
  });

  it("keeps each user's captures apart, even with the same key", async () => {
    const userA = await createTestUser(database.db);
    const userB = await createTestUser(database.db);
    const idempotencyKey = randomUUID();

    await submit(userA, fields({ text: "A's thought", idempotencyKey }));
    await submit(userB, fields({ text: "B's thought", idempotencyKey }));

    const textsOf = async (userId: string) =>
      (await listDiscoveries({ db: database.db }, userId, {})).discoveries.map((d) => d.text);
    expect(await textsOf(userA)).toEqual(["A's thought"]);
    expect(await textsOf(userB)).toEqual(["B's thought"]);
  });
});
