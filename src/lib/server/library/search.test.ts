import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { updateSettings } from "../account";
import { evaluations } from "../db/schema";
import { claimIdsWithVerdict } from "../evaluation";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import { createTestUser } from "../testing/users";
import {
  addNote,
  addTags,
  captureText,
  deleteNote,
  editNote,
  getDiscovery,
  listCategories,
  removeTag,
  saveClaims,
  saveSummary,
  searchDiscoveries,
  SEARCH_PAGE_SIZE,
  setDiscoveryCategory,
  setReviewStatus,
  updateSource,
  type LibraryDependencies,
  type SearchFilters,
} from "./index";

describe("search", () => {
  let database: TestDatabase;
  let clock: FakeClock;
  let deps: LibraryDependencies;

  beforeAll(async () => {
    database = await createTestDatabase();
    clock = createFakeClock(new Date("2026-12-10T09:00:00Z"));
    deps = { db: database.db, clock };
  });

  afterAll(async () => {
    await database.close();
  });

  async function capture(userId: string, text: string, source?: { kind: string; name: string }) {
    clock.advance(60_000);
    const result = await captureText(deps, userId, { text, source, idempotencyKey: randomUUID() });
    if (!result.ok || !result.discoveryId) throw new Error("capture failed");
    return result.discoveryId;
  }

  async function found(userId: string, query: string, filters: SearchFilters = {}) {
    const page = await searchDiscoveries(deps, userId, { query, filters });
    return page.results.map((result) => result.id);
  }

  describe("matching", () => {
    it("ignores accents, both ways", async () => {
      const userId = await createTestUser(database.db);
      const accented = await capture(userId, "Un événement important pour le sommeil");
      const plain = await capture(userId, "Another evenement written without accents");
      expect(await found(userId, "evenement")).toEqual(expect.arrayContaining([accented, plain]));
      expect(await found(userId, "événement")).toEqual(expect.arrayContaining([accented, plain]));
    });

    it('stems French: "enfant" finds "enfants"', async () => {
      const userId = await createTestUser(database.db);
      await updateSettings(database.db, userId, { aiEnabled: true, preferredLanguage: "fr" });
      const id = await capture(userId, "Les enfants qui lisent le soir s'endorment plus vite");
      expect(await found(userId, "enfant")).toEqual([id]);
      expect(await found(userId, "lire")).toEqual([]); // Irregular forms are out of scope (ticket 01).
    });

    it('stems English: "runs" finds "running"', async () => {
      const userId = await createTestUser(database.db);
      const id = await capture(userId, "Running three times a week improves mood");
      expect(await found(userId, "runs")).toEqual([id]);
      expect(await found(userId, "improve")).toEqual([id]);
    });

    it("matches under both dictionaries, whatever the Discovery's language", async () => {
      const userId = await createTestUser(database.db);
      const id = await capture(userId, "Le jogging améliore l'humeur");
      // A French Discovery: "improvements" means nothing in French, but the English
      // query form of a French word still matches through the French dictionary.
      await saveClaims(deps, userId, id, { language: "fr", claims: [] });
      expect(await found(userId, "humeur")).toEqual([id]);
      expect(await found(userId, "ameliorer")).toEqual([id]);
    });

    it("searches Claims, Summary, Notes, Tags and the Source name", async () => {
      const userId = await createTestUser(database.db);
      const id = await capture(userId, "An idea", { kind: "person", name: "Grandmother" });
      await saveClaims(deps, userId, id, {
        language: "en",
        claims: [{ text: "Magnesium glycinate shortens sleep latency", riskLevel: "elevated" }],
      });
      await saveSummary(deps, userId, id, "A short explanation about circadian rhythm.");
      await addNote(deps, userId, id, "Ask the pharmacist about dosage");
      await addTags(deps, userId, id, "insomnia");
      for (const query of ["glycinate", "circadian", "pharmacist", "insomnia", "grandmother"]) {
        expect(await found(userId, query)).toEqual([id]);
      }
    });

    it("keeps the search document up to date when a part changes or goes", async () => {
      const userId = await createTestUser(database.db);
      const id = await capture(userId, "An idea", { kind: "book", name: "Why We Sleep" });
      const note = await addNote(deps, userId, id, "Remember the tortoise");
      if (!note.ok) throw new Error("addNote failed");
      expect(await found(userId, "tortoise")).toEqual([id]);

      await editNote(deps, userId, note.noteId, "Remember the hare");
      expect(await found(userId, "tortoise")).toEqual([]);
      expect(await found(userId, "hare")).toEqual([id]);

      await deleteNote(deps, userId, note.noteId);
      expect(await found(userId, "hare")).toEqual([]);

      await addTags(deps, userId, id, "melatonin");
      await removeTag(deps, userId, id, "melatonin");
      expect(await found(userId, "melatonin")).toEqual([]);

      const sourceId = (await getDiscovery(deps, userId, id))?.source?.id ?? "";
      await updateSource(deps, userId, sourceId, { kind: "book", name: "Nightly Rest Guide" });
      expect(await found(userId, "why we sleep")).toEqual([]);
      expect(await found(userId, "nightly rest")).toEqual([id]);
    });

    it("highlights the matched words in the Discovery's text", async () => {
      const userId = await createTestUser(database.db);
      await capture(userId, "Un événement important");
      const [result] = (await searchDiscoveries(deps, userId, { query: "evenement" })).results;
      expect(result?.segments).toEqual([
        { text: "Un ", match: false },
        { text: "événement", match: true },
        { text: " important", match: false },
      ]);
    });

    it("accepts any input as keywords without failing", async () => {
      const userId = await createTestUser(database.db);
      await capture(userId, "Something");
      for (const query of ["!!! & | ' \"", "(", "-", ":*", "a OR", "\\"]) {
        await expect(searchDiscoveries(deps, userId, { query })).resolves.toBeDefined();
      }
    });
  });

  describe("filters", () => {
    it("combine with keywords and with each other", async () => {
      const userId = await createTestUser(database.db);
      const sleep = (await listCategories(deps, userId)).find((c) => c.name === "Sleep")?.id ?? "";
      const a = await capture(userId, "Magnesium before bed", {
        kind: "book",
        name: "Why We Sleep",
      });
      const b = await capture(userId, "Magnesium for cramps");
      const c = await capture(userId, "Dark rooms help", { kind: "book", name: "Why We Sleep" });
      await setDiscoveryCategory(deps, userId, a, sleep);
      await setDiscoveryCategory(deps, userId, c, sleep);
      await addTags(deps, userId, a, "supplements");
      await addTags(deps, userId, b, "Supplements");
      await setReviewStatus(deps, userId, a, "kept");
      const sourceId = (await getDiscovery(deps, userId, a))?.source?.id ?? "";

      expect((await found(userId, "magnesium")).sort()).toEqual([a, b].sort());
      expect(await found(userId, "magnesium", { categoryId: sleep })).toEqual([a]);
      expect((await found(userId, "", { tag: " SUPPLEMENTS " })).sort()).toEqual([a, b].sort());
      expect((await found(userId, "", { sourceId })).sort()).toEqual([a, c].sort());
      expect(await found(userId, "", { reviewStatus: "kept" })).toEqual([a]);
      expect(
        await found(userId, "", {
          categoryId: sleep,
          tag: "supplements",
          reviewStatus: "kept",
          sourceId,
        })
      ).toEqual([a]);
      expect(await found(userId, "dark", { tag: "supplements" })).toEqual([]);
    });

    it("filters by the latest Verdict on any Claim", async () => {
      const userId = await createTestUser(database.db);
      const a = await capture(userId, "Idea A");
      const b = await capture(userId, "Idea B");
      const [claimA] =
        (await saveClaims(deps, userId, a, {
          language: "en",
          claims: [{ text: "Claim A is checkable", riskLevel: "low" }],
        })) ?? [];
      const [claimB] =
        (await saveClaims(deps, userId, b, {
          language: "en",
          claims: [{ text: "Claim B is checkable", riskLevel: "low" }],
        })) ?? [];
      // Fixture: Evaluations as the Evaluation module would have stored them.
      const evaluation = (claimId: string, verdict: string, at: string) => ({
        id: randomUUID(),
        userId,
        claimId,
        status: "completed" as const,
        verdict: verdict as "some_support",
        explanation: "An explanation.",
        nextAttemptAt: new Date(at),
        createdAt: new Date(at),
        updatedAt: new Date(at),
        completedAt: new Date(at),
      });
      await database.db
        .insert(evaluations)
        .values([
          evaluation(claimA ?? "", "not_supported", "2026-12-01T00:00:00Z"),
          evaluation(claimA ?? "", "well_supported", "2026-12-05T00:00:00Z"),
          evaluation(claimB ?? "", "not_supported", "2026-12-02T00:00:00Z"),
        ]);

      const wellSupported = await claimIdsWithVerdict(deps, userId, "well_supported");
      expect(await found(userId, "", { claimIds: wellSupported })).toEqual([a]);
      // A's earlier "not supported" is history: only B's latest counts.
      const notSupported = await claimIdsWithVerdict(deps, userId, "not_supported");
      expect(await found(userId, "", { claimIds: notSupported })).toEqual([b]);
      expect(await found(userId, "", { claimIds: [] })).toEqual([]);
    });
  });

  it("pages results", async () => {
    const userId = await createTestUser(database.db);
    for (let i = 0; i < SEARCH_PAGE_SIZE + 2; i++)
      await capture(userId, `Walking idea ${String(i)}`);
    const first = await searchDiscoveries(deps, userId, { query: "walking" });
    const second = await searchDiscoveries(deps, userId, { query: "walking", page: 1 });
    expect(first.results).toHaveLength(SEARCH_PAGE_SIZE);
    expect(first.hasMore).toBe(true);
    expect(second.results).toHaveLength(2);
    expect(second.hasMore).toBe(false);
  });

  it("only ever returns the acting user's Discoveries", async () => {
    const alice = await createTestUser(database.db);
    const bob = await createTestUser(database.db);
    const aliceId = await capture(alice, "Secret magnesium routine", {
      kind: "person",
      name: "Aunt",
    });
    const aliceSource = (await getDiscovery(deps, alice, aliceId))?.source?.id ?? "";
    const aliceCategory = (await getDiscovery(deps, alice, aliceId))?.category.id ?? "";
    await addTags(deps, alice, aliceId, "private");

    expect(await found(bob, "magnesium")).toEqual([]);
    expect(await found(bob, "", { sourceId: aliceSource })).toEqual([]);
    expect(await found(bob, "", { categoryId: aliceCategory })).toEqual([]);
    expect(await found(bob, "", { tag: "private" })).toEqual([]);
    const aliceClaims =
      (await saveClaims(deps, alice, aliceId, {
        language: "en",
        claims: [{ text: "A claim of Alice's", riskLevel: "low" }],
      })) ?? [];
    expect(await found(bob, "", { claimIds: aliceClaims })).toEqual([]);
    expect(await found(alice, "magnesium")).toEqual([aliceId]);
  });
});
