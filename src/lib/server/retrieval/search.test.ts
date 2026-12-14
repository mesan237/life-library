import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { captureText, setReviewStatus, type LibraryDependencies } from "../library";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import { createTestUser } from "../testing/users";
import {
  createWordEmbedder,
  embedDiscovery,
  localQueryEmbedder,
  readEmbedRequest,
  remoteQueryEmbedder,
  searchLibrary,
  startEmbeddingEndpoint,
  type Embedder,
} from "./index";

// The stand-in embedder matches on shared words, and word search needs every
// word of the query. So a Discovery that lacks one of the query's words, but
// shares all the others, is a meaning match only.
const QUERY = "quiet bedroom darkness improves deep restful sleep tonight";
const BOTH = "Quiet bedroom darkness improves deep restful sleep tonight.";
const MEANING_ONLY = "Quiet bedroom darkness improves deep restful sleep.";
const WORDS_ONLY =
  "Tonight a quiet bedroom, darkness, cool air, no screens, soft music, warm socks, herbal tea and a book improves deep restful sleep for children, parents and grandparents alike.";
const UNRELATED = "Taxes on sugary drinks reduced consumption in Mexico.";

describe("retrieval: search by meaning", () => {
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

  /** A Discovery with its embedding already computed. */
  async function discovery(userId: string, text: string) {
    clock.advance(1_000);
    const captured = await captureText(library, userId, { text, idempotencyKey: randomUUID() });
    if (!captured.ok || !captured.discoveryId) throw new Error("capture failed");
    await embedDiscovery({ db: database.db, clock, embedder }, captured.discoveryId);
    return captured.discoveryId;
  }

  const search = (
    userId: string,
    query: string,
    options: Parameters<typeof searchLibrary>[2] extends infer O ? Partial<O> : never = {}
  ) =>
    searchLibrary({ db: database.db, embedQuery: localQueryEmbedder(embedder) }, userId, {
      query,
      ...options,
    });

  it("merges word and meaning matches, marking those found by meaning only", async () => {
    const userId = await createTestUser(database.db);
    const both = await discovery(userId, BOTH);
    const meaningOnly = await discovery(userId, MEANING_ONLY);
    const wordsOnly = await discovery(userId, WORDS_ONLY);
    await discovery(userId, UNRELATED);

    const found = await search(userId, QUERY);
    expect(found.byMeaning).toBe(true);
    expect(found.results[0]?.id).toBe(both);
    expect(new Map(found.results.map((result) => [result.id, result.closeInMeaning]))).toEqual(
      new Map([
        [both, false],
        [meaningOnly, true],
        [wordsOnly, false],
      ])
    );
    // Word matches keep their highlights.
    const wordRow = found.results.find((result) => result.id === wordsOnly);
    expect(wordRow?.segments.some((segment) => segment.match)).toBe(true);
  });

  it("applies the filters to meaning matches too", async () => {
    const userId = await createTestUser(database.db);
    const kept = await discovery(userId, MEANING_ONLY);
    const archived = await discovery(userId, `${MEANING_ONLY} Again.`);
    await setReviewStatus(library, userId, kept, "kept");
    await setReviewStatus(library, userId, archived, "archived");

    const found = await search(userId, QUERY, { filters: { reviewStatus: "kept" } });
    expect(found.results.map((result) => result.id)).toEqual([kept]);
    expect(await search(userId, QUERY, { filters: { claimIds: [] } })).toMatchObject({
      results: [],
    });
  });

  it("uses words only when search by meaning is off, fails, or is too slow", async () => {
    const userId = await createTestUser(database.db);
    await discovery(userId, MEANING_ONLY);
    const both = await discovery(userId, BOTH);

    const off = await searchLibrary({ db: database.db, embedQuery: null }, userId, {
      query: QUERY,
    });
    expect(off).toMatchObject({ byMeaning: false });
    expect(off.results.map((result) => result.id)).toEqual([both]);

    const failing: Embedder = {
      model: "failing",
      embed: () => Promise.reject(new Error("no model")),
    };
    const slow: Embedder = {
      model: "slow",
      embed: () => new Promise(() => undefined),
    };
    for (const embedQuery of [localQueryEmbedder(failing), localQueryEmbedder(slow, 50)]) {
      const found = await searchLibrary({ db: database.db, embedQuery }, userId, { query: QUERY });
      expect(found.byMeaning).toBe(false);
      expect(found.results.map((result) => result.id)).toEqual([both]);
    }
  });

  it("finds French Discoveries by meaning, with or without accents", async () => {
    const userId = await createTestUser(database.db);
    const french = await discovery(
      userId,
      "Une chambre calme et sombre améliore un sommeil profond et réparateur."
    );
    const found = await search(
      userId,
      "chambre calme sombre ameliore sommeil profond reparateur cette nuit"
    );
    expect(found.results.map((result) => [result.id, result.closeInMeaning])).toEqual([
      [french, true],
    ]);
  });

  it("works as M1 without keywords: filters only, no meaning", async () => {
    const userId = await createTestUser(database.db);
    const id = await discovery(userId, BOTH);
    await setReviewStatus(library, userId, id, "kept");
    const found = await search(userId, "", { filters: { reviewStatus: "kept" } });
    expect(found).toMatchObject({ byMeaning: false, results: [{ id, closeInMeaning: false }] });
  });

  it("never shows another user's Discoveries", async () => {
    const owner = await createTestUser(database.db);
    const other = await createTestUser(database.db);
    await discovery(owner, BOTH);
    await discovery(owner, MEANING_ONLY);
    expect((await search(other, QUERY)).results).toEqual([]);
  });

  describe("the worker's embedding endpoint", () => {
    const secret = "a-secret-that-is-long-enough-for-the-endpoint";
    let url: string;
    let close: () => Promise<void>;

    beforeAll(async () => {
      const server = await startEmbeddingEndpoint({ embedder, secret, host: "127.0.0.1", port: 0 });
      url = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
      close = () =>
        new Promise((resolve) =>
          server.close(() => {
            resolve();
          })
        );
    });

    afterAll(async () => {
      await close();
    });

    const post = (
      body: unknown,
      headers: Record<string, string> = { "x-embeddings-secret": secret }
    ) =>
      fetch(`${url}/embed`, {
        method: "POST",
        headers: { "content-type": "application/json", ...headers },
        body: JSON.stringify(body),
      });

    it("embeds texts for the web app, with the secret", async () => {
      const response = await post({ texts: ["sleep"], kind: "query" });
      expect(response.status).toBe(200);
      const body = (await response.json()) as { vectors: number[][] };
      expect(body.vectors).toEqual(await embedder.embed(["sleep"], "query"));
      const embedQuery = remoteQueryEmbedder({ url, secret });
      expect(await embedQuery("sleep")).toEqual(body.vectors[0]);
    });

    it("refuses a missing or wrong secret, a wrong path, and requests over the limits", async () => {
      expect((await post({ texts: ["a"], kind: "query" }, {})).status).toBe(401);
      expect(
        (await post({ texts: ["a"], kind: "query" }, { "x-embeddings-secret": "wrong" })).status
      ).toBe(401);
      expect((await fetch(`${url}/other`, { method: "POST" })).status).toBe(404);
      expect((await post({ texts: ["a"], kind: "other" })).status).toBe(400);
      expect(
        (await post({ texts: Array.from({ length: 17 }, () => "a"), kind: "query" })).status
      ).toBe(400);
      expect((await post({ texts: ["a".repeat(2001)], kind: "query" })).status).toBe(400);
      expect(readEmbedRequest({ texts: [], kind: "query" })).toBeNull();

      // The web app then searches by words only.
      expect(await remoteQueryEmbedder({ url, secret: "wrong" })("sleep")).toBeNull();
      expect(await remoteQueryEmbedder({ url: "http://127.0.0.1:9", secret })("sleep")).toBeNull();
    });
  });
});
