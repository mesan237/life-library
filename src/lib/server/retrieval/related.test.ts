import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { captureText, type LibraryDependencies } from "../library";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import { createTestUser } from "../testing/users";
import { createWordEmbedder, embedDiscovery, relatedDiscoveries, RELATED_LIMIT } from "./index";

// With the stand-in embedder, closeness follows shared words: a Discovery that
// lacks one or two of ten words is close; one that shares six of ten isn't.
const WORDS = [
  "morning",
  "daylight",
  "outside",
  "within",
  "first",
  "hour",
  "waking",
  "sets",
  "body",
  "clock",
];
const textOf = (words: string[]) => `${words.join(" ")}.`;
const without = (...dropped: string[]) => WORDS.filter((word) => !dropped.includes(word));

describe("retrieval: Related Discoveries", () => {
  let database: TestDatabase;
  let clock: FakeClock;
  let library: LibraryDependencies;
  const embedder = createWordEmbedder();

  beforeAll(async () => {
    database = await createTestDatabase();
    clock = createFakeClock(new Date("2026-12-14T09:00:00Z"));
    library = { db: database.db, clock };
  });

  afterAll(async () => {
    await database.close();
  });

  async function discovery(userId: string, text: string, { embed = true } = {}) {
    clock.advance(1_000);
    const captured = await captureText(library, userId, { text, idempotencyKey: randomUUID() });
    if (!captured.ok || !captured.discoveryId) throw new Error("capture failed");
    if (embed) await embedDiscovery({ db: database.db, clock, embedder }, captured.discoveryId);
    return captured.discoveryId;
  }

  const related = (userId: string, discoveryId: string) =>
    relatedDiscoveries({ db: database.db }, userId, discoveryId);

  it("lists the closest of the user's other Discoveries, best first, above the threshold", async () => {
    const userId = await createTestUser(database.db);
    const base = await discovery(userId, textOf(WORDS));
    const oneOff = await discovery(userId, textOf(without("clock")));
    const twoOff = await discovery(userId, textOf(without("clock", "body")));
    const distant = await discovery(
      userId,
      textOf([...WORDS.slice(0, 6), "taxes", "sugary", "drinks", "mexico"])
    );

    const found = await related(userId, base);
    expect(found.map((row) => row.id)).toEqual([oneOff, twoOff]);
    expect(found.map((row) => row.id)).not.toContain(base);
    expect(found.map((row) => row.id)).not.toContain(distant);
    expect(found[0]).toMatchObject({ categoryName: expect.any(String) as unknown });
  });

  it("shows at most 5", async () => {
    const userId = await createTestUser(database.db);
    const base = await discovery(userId, textOf(WORDS));
    for (const word of WORDS.slice(0, RELATED_LIMIT + 2))
      await discovery(userId, textOf(without(word)));
    expect(await related(userId, base)).toHaveLength(RELATED_LIMIT);
  });

  it("is empty for a Discovery without an embedding yet, and leaves out those without one", async () => {
    const userId = await createTestUser(database.db);
    const waiting = await discovery(userId, textOf(WORDS), { embed: false });
    expect(await related(userId, waiting)).toEqual([]);

    const base = await discovery(userId, textOf(WORDS));
    expect((await related(userId, base)).map((row) => row.id)).not.toContain(waiting);
  });

  it("follows a new embedding once it is computed", async () => {
    const userId = await createTestUser(database.db);
    const base = await discovery(userId, textOf(WORDS));
    expect(await related(userId, base)).toEqual([]);
    const later = await discovery(userId, textOf(without("hour")));
    expect((await related(userId, base)).map((row) => row.id)).toEqual([later]);
  });

  it("never lists or reads another user's Discoveries", async () => {
    const owner = await createTestUser(database.db);
    const other = await createTestUser(database.db);
    const mine = await discovery(owner, textOf(WORDS));
    await discovery(other, textOf(without("clock")));
    expect(await related(owner, mine)).toEqual([]);
    // Asking about someone else's Discovery gives nothing.
    expect(await related(other, mine)).toEqual([]);
  });
});
