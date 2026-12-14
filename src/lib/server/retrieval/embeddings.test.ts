import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { scheduleDeletion, updateSettings } from "../account";
import { discoveryEmbeddings } from "../db/schema";
import { captureText, deleteDiscovery, saveSummary, type LibraryDependencies } from "../library";
import { queueDiscovery } from "../processing";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createFakeMailer } from "../testing/fake-mailer";
import { createFakeQueue, type FakeQueue } from "../testing/fake-queue";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import { createTestUser } from "../testing/users";
import {
  createWordEmbedder,
  embedDiscovery,
  embeddingText,
  sweepEmbeddings,
  SWEEP_LIMITS,
  type Embedder,
  type EmbeddingDependencies,
} from "./index";

const cosine = (a: number[], b: number[]) =>
  a.reduce((sum, value, i) => sum + value * (b[i] ?? 0), 0);

describe("retrieval: Discovery embeddings", () => {
  let database: TestDatabase;
  let clock: FakeClock;
  let queue: FakeQueue;
  let embedder: Embedder & { calls: number };
  let deps: EmbeddingDependencies;
  let library: LibraryDependencies;

  /** The word embedder, counting how many texts it was asked to embed. */
  function countingEmbedder(model = "fake-words"): Embedder & { calls: number } {
    const inner = createWordEmbedder();
    const counting = {
      model,
      calls: 0,
      embed(texts: string[], kind: "passage" | "query") {
        counting.calls += texts.length;
        return inner.embed(texts, kind);
      },
    };
    return counting;
  }

  beforeAll(async () => {
    database = await createTestDatabase();
    clock = createFakeClock(new Date("2026-12-14T09:00:00Z"));
    queue = createFakeQueue();
    library = { db: database.db, clock };
  });

  beforeEach(() => {
    clock.advance(60_000);
    queue.take();
    embedder = countingEmbedder();
    deps = { db: database.db, clock, embedder };
  });

  afterAll(async () => {
    await database.close();
  });

  async function discovery(userId: string, text = "Short walks after meals steady blood sugar.") {
    const captured = await captureText(library, userId, { text, idempotencyKey: randomUUID() });
    if (!captured.ok || !captured.discoveryId) throw new Error("capture failed");
    return captured.discoveryId;
  }

  const stored = async (discoveryId: string) =>
    (
      await database.db
        .select()
        .from(discoveryEmbeddings)
        .where(eq(discoveryEmbeddings.discoveryId, discoveryId))
    )[0];

  it("queues an embedding job for a new Discovery only when search by meaning is on", async () => {
    const userId = await createTestUser(database.db);
    const off = await discovery(userId);
    await queueDiscovery({ db: database.db, clock, queue }, userId, off);
    expect(queue.take().filter((job) => job.kind === "embedding")).toEqual([]);

    const on = await discovery(userId);
    await queueDiscovery({ db: database.db, clock, queue, embeddings: true }, userId, on);
    expect(queue.take().filter((job) => job.kind === "embedding")).toEqual([
      { stepId: on, delaySeconds: 0, kind: "embedding" },
    ]);
  });

  it("embeds a Discovery from its text and Summary, for its owner", async () => {
    const userId = await createTestUser(database.db);
    const id = await discovery(userId);
    expect(await embedDiscovery(deps, id)).toBe(true);
    const row = await stored(id);
    expect(row).toMatchObject({ userId, model: "fake-words" });
    expect(row?.embedding).toHaveLength(384);
    expect(embeddingText({ text: "Text", summary: null })).toBe("Text");
    expect(embeddingText({ text: "Text", summary: "Summary" })).toBe("Text\n\nSummary");
  });

  it("computes again only when the text, the Summary or the model changes", async () => {
    const userId = await createTestUser(database.db);
    const id = await discovery(userId);
    await embedDiscovery(deps, id);
    const first = await stored(id);

    expect(await embedDiscovery(deps, id)).toBe(false);
    expect(embedder.calls).toBe(1);

    await saveSummary({ db: database.db }, userId, id, "A summary about glucose.");
    clock.advance(1_000);
    expect(await embedDiscovery(deps, id)).toBe(true);
    const second = await stored(id);
    expect(second?.textHash).not.toBe(first?.textHash);
    expect(second?.embedding).not.toEqual(first?.embedding);

    const otherModel = { db: database.db, clock, embedder: countingEmbedder("another-model") };
    expect(await embedDiscovery(otherModel, id)).toBe(true);
    expect((await stored(id))?.model).toBe("another-model");
  });

  it("embeds with AI off, but not for an account scheduled for deletion", async () => {
    const aiOff = await createTestUser(database.db);
    await updateSettings(database.db, aiOff, { aiEnabled: false, preferredLanguage: "en" });
    const kept = await discovery(aiOff);
    expect(await embedDiscovery(deps, kept)).toBe(true);

    const leaving = await createTestUser(database.db);
    const gone = await discovery(leaving);
    await scheduleDeletion({ db: database.db, clock, mailer: createFakeMailer() }, leaving);
    expect(await embedDiscovery(deps, gone)).toBe(false);
    expect(await stored(gone)).toBeUndefined();
  });

  it("does nothing for a Discovery deleted before its job runs, and its embedding goes with it", async () => {
    const userId = await createTestUser(database.db);
    const id = await discovery(userId);
    await embedDiscovery(deps, id);
    expect(await deleteDiscovery(library, userId, id)).toBeTruthy();
    expect(await stored(id)).toBeUndefined();
    expect(await embedDiscovery(deps, id)).toBe(false);
  });

  it("gives texts that share words closer vectors with the fake embedder, and the same vector each time", async () => {
    const fake = createWordEmbedder();
    const [walk, walkAgain, sugar, tax] = await fake.embed(
      [
        "Walking after meals lowers blood sugar",
        "Walking after meals lowers blood sugar",
        "Blood sugar after meals",
        "Taxes on cigarettes",
      ],
      "passage"
    );
    if (!walk || !walkAgain || !sugar || !tax) throw new Error("missing vectors");
    expect(walk).toEqual(walkAgain);
    expect(cosine(walk, sugar)).toBeGreaterThan(cosine(walk, tax));
    expect(cosine(walk, walk)).toBeCloseTo(1, 6);
    // A text with no words still gets a usable vector.
    const [empty] = await fake.embed([""], "passage");
    expect(empty && Math.hypot(...empty)).toBeCloseTo(1, 6);
  });

  it("sweeps the library in batches, starts again after the end, and catches stale ones", async () => {
    // A database of its own, so the count of Discoveries is known.
    const own = await createTestDatabase();
    try {
      const ownLibrary = { db: own.db, clock };
      const ownDeps = { db: own.db, clock, embedder };
      const userId = await createTestUser(own.db);
      const ids: string[] = [];
      for (let i = 0; i < SWEEP_LIMITS.embed + 5; i++) {
        const captured = await captureText(ownLibrary, userId, {
          text: `Discovery number ${String(i)} about habits`,
          idempotencyKey: randomUUID(),
        });
        if (captured.ok && captured.discoveryId) ids.push(captured.discoveryId);
      }

      expect(await sweepEmbeddings(ownDeps)).toBe(SWEEP_LIMITS.embed);
      expect(await sweepEmbeddings(ownDeps)).toBe(5);
      expect(await sweepEmbeddings(ownDeps)).toBe(0); // the end: starts again
      expect(await sweepEmbeddings(ownDeps)).toBe(0); // everything is current
      expect(await own.db.$count(discoveryEmbeddings)).toBe(ids.length);

      // A Summary saved while its job was lost: the next pass finds it.
      await saveSummary({ db: own.db }, userId, ids[3] ?? "", "A new summary.");
      let caught = 0;
      for (let run = 0; run < 3 && caught === 0; run++) caught = await sweepEmbeddings(ownDeps);
      expect(caught).toBe(1);
    } finally {
      await own.close();
    }
  });
});
