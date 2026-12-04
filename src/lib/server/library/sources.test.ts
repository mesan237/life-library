import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import { createTestUser } from "../testing/users";
import {
  captureText,
  deleteDiscovery,
  getDiscovery,
  getSource,
  listDiscoveries,
  listSources,
  updateSource,
  type LibraryDependencies,
  type TextCaptureInput,
} from "./index";

const MINUTE = 60_000;

describe("library: Sources", () => {
  let database: TestDatabase;
  let clock: FakeClock;
  let deps: LibraryDependencies;

  beforeAll(async () => {
    database = await createTestDatabase();
    clock = createFakeClock(new Date("2026-12-04T09:00:00Z"));
    deps = { db: database.db, clock };
  });

  afterAll(async () => {
    await database.close();
  });

  async function capture(userId: string, source: TextCaptureInput["source"], text = "An idea") {
    clock.advance(MINUTE);
    const result = await captureText(deps, userId, { text, source, idempotencyKey: randomUUID() });
    if (!result.ok || !result.discoveryId)
      throw new Error(`capture failed: ${JSON.stringify(result)}`);
    return result.discoveryId;
  }

  async function sourceOf(userId: string, discoveryId: string) {
    const source = (await getDiscovery(deps, userId, discoveryId))?.source;
    if (!source) throw new Error("no Source");
    return source;
  }

  it("captures without a Source", async () => {
    const userId = await createTestUser(database.db);
    const discoveryId = await capture(userId, undefined);
    expect((await getDiscovery(deps, userId, discoveryId))?.source).toBeNull();
    expect(await listSources(deps, userId)).toEqual([]);
  });

  it("creates a Source from its details, tidying the name", async () => {
    const userId = await createTestUser(database.db);
    const discoveryId = await capture(userId, { kind: "person", name: "  Aminata   Diallo " });
    expect(await sourceOf(userId, discoveryId)).toMatchObject({
      kind: "person",
      name: "Aminata Diallo",
      url: null,
    });
  });

  it("reuses a Source by name, ignoring case, so one Source has many Discoveries", async () => {
    const userId = await createTestUser(database.db);
    const first = await capture(userId, { kind: "book", name: "Why We Sleep" }, "One");
    const second = await capture(userId, { kind: "book", name: "why we sleep" }, "Two");
    const byId = await capture(userId, { id: (await sourceOf(userId, first)).id }, "Three");

    const source = await sourceOf(userId, first);
    expect((await sourceOf(userId, second)).id).toBe(source.id);
    expect((await sourceOf(userId, byId)).id).toBe(source.id);
    expect((await getSource(deps, userId, source.id))?.discoveryCount).toBe(3);

    const page = await listDiscoveries(deps, userId, { sourceId: source.id });
    expect(page.discoveries.map((d) => d.text)).toEqual(["Three", "Two", "One"]);
    expect(page.discoveries[0]?.sourceName).toBe("Why We Sleep");
  });

  it("needs a web address for a URL Source, and names it after the address by default", async () => {
    const userId = await createTestUser(database.db);
    const failure = await captureText(deps, userId, {
      text: "Idea",
      source: { kind: "url", name: "An article" },
      idempotencyKey: randomUUID(),
    });
    expect(failure).toEqual({ ok: false, reason: "source_url_required" });

    const discoveryId = await capture(userId, { kind: "url", name: "", url: "www.example.com/a" });
    expect(await sourceOf(userId, discoveryId)).toMatchObject({
      kind: "url",
      name: "https://www.example.com/a",
      url: "https://www.example.com/a",
    });
  });

  it("rejects invalid Source details and unknown Source ids, storing nothing", async () => {
    const userId = await createTestUser(database.db);
    const attempt = (source: TextCaptureInput["source"]) =>
      captureText(deps, userId, { text: "Idea", source, idempotencyKey: randomUUID() });

    expect(await attempt({ kind: "podcast", name: "Huberman" })).toEqual({
      ok: false,
      reason: "source_kind_invalid",
    });
    expect(await attempt({ kind: "person", name: "  " })).toEqual({
      ok: false,
      reason: "source_name_empty",
    });
    expect(await attempt({ kind: "person", name: "x".repeat(201) })).toEqual({
      ok: false,
      reason: "source_name_too_long",
    });
    expect(await attempt({ kind: "other", name: "Site", url: "javascript:alert(1)" })).toEqual({
      ok: false,
      reason: "source_url_invalid",
    });
    expect(await attempt({ id: randomUUID() })).toEqual({ ok: false, reason: "source_not_found" });
    expect((await listDiscoveries(deps, userId)).discoveries).toEqual([]);
    expect(await listSources(deps, userId)).toEqual([]);
  });

  it("does not create a second Source when the same capture is sent twice", async () => {
    const userId = await createTestUser(database.db);
    const input = {
      text: "Idea",
      source: { kind: "person", name: "Kofi" },
      idempotencyKey: randomUUID(),
    };
    await captureText(deps, userId, input);
    await captureText(deps, userId, input);
    expect((await listSources(deps, userId)).map((s) => s.name)).toEqual(["Kofi"]);
  });

  it("lists Sources most recently used first, with their kind and number of Discoveries", async () => {
    const userId = await createTestUser(database.db);
    const book = await capture(userId, { kind: "book", name: "Atomic Habits" });
    await capture(userId, { kind: "person", name: "Grandma" });
    const bookId = (await sourceOf(userId, book)).id;
    await capture(userId, { id: bookId });

    const list = await listSources(deps, userId);
    expect(list.map((s) => [s.name, s.kind, s.discoveryCount])).toEqual([
      ["Atomic Habits", "book", 2],
      ["Grandma", "person", 1],
    ]);
    expect(list[0]?.lastUsedAt).toEqual(clock.now());
  });

  it("edits a Source's name, kind and web address", async () => {
    const userId = await createTestUser(database.db);
    const discoveryId = await capture(userId, { kind: "other", name: "podcast ep 12" });
    const { id } = await sourceOf(userId, discoveryId);

    expect(
      await updateSource(deps, userId, id, {
        kind: "url",
        name: "Huberman Lab, episode 12",
        url: "https://example.com/ep12",
      })
    ).toEqual({ ok: true });
    expect(await getSource(deps, userId, id)).toMatchObject({
      kind: "url",
      name: "Huberman Lab, episode 12",
      url: "https://example.com/ep12",
    });
    expect(await updateSource(deps, userId, id, { kind: "url", name: "No address" })).toEqual({
      ok: false,
      reason: "url_required",
    });
    expect(await updateSource(deps, userId, randomUUID(), { kind: "book", name: "X" })).toEqual({
      ok: false,
      reason: "not_found",
    });
  });

  it("keeps the Source when its Discovery is deleted", async () => {
    const userId = await createTestUser(database.db);
    const discoveryId = await capture(userId, { kind: "person", name: "Sami" });
    const { id } = await sourceOf(userId, discoveryId);
    await deleteDiscovery(deps, userId, discoveryId);
    expect((await getSource(deps, userId, id))?.discoveryCount).toBe(0);
  });

  it("keeps each user's Sources to themselves", async () => {
    const alice = await createTestUser(database.db);
    const bob = await createTestUser(database.db);
    const aliceDiscovery = await capture(alice, { kind: "person", name: "Aminata" });
    const aliceSource = await sourceOf(alice, aliceDiscovery);

    // Bob naming a Source the same gets his own, not Alice's.
    const bobDiscovery = await capture(bob, { kind: "person", name: "Aminata" });
    expect((await sourceOf(bob, bobDiscovery)).id).not.toBe(aliceSource.id);

    // Bob cannot attach, read, list or edit Alice's Source.
    expect(
      await captureText(deps, bob, {
        text: "Idea",
        source: { id: aliceSource.id },
        idempotencyKey: randomUUID(),
      })
    ).toEqual({ ok: false, reason: "source_not_found" });
    expect(await getSource(deps, bob, aliceSource.id)).toBeNull();
    expect((await listDiscoveries(deps, bob, { sourceId: aliceSource.id })).discoveries).toEqual(
      []
    );
    expect(
      await updateSource(deps, bob, aliceSource.id, { kind: "person", name: "Taken over" })
    ).toEqual({ ok: false, reason: "not_found" });
    expect((await listSources(deps, bob)).map((s) => s.discoveryCount)).toEqual([1]);
    expect((await getSource(deps, alice, aliceSource.id))?.name).toBe("Aminata");
  });
});
