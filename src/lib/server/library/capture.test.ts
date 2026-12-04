import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import { createTestUser } from "../testing/users";
import {
  captureText,
  getDiscovery,
  isSingleUrl,
  LIMITS,
  listDiscoveries,
  type LibraryDependencies,
} from "./index";

const MINUTE = 60_000;

describe("library: manual capture", () => {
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

  const capture = (
    userId: string,
    text: string,
    extra: { note?: string; idempotencyKey?: string } = {}
  ) => captureText(deps, userId, { text, idempotencyKey: randomUUID(), ...extra });

  it("keeps the text and Note exactly as typed", async () => {
    const userId = await createTestUser(database.db);
    const text = "  Magnesium glycinate helps me fall asleep.\n\nAminata said so — à essayer.  ";
    const note = "Ask the pharmacist first.\n";

    const result = await capture(userId, text, { note });

    expect(result).toMatchObject({ ok: true, created: true });
    if (!result.ok) return;
    const discovery = await getDiscovery(deps, userId, result.discoveryId ?? "");
    expect(discovery).toMatchObject({ author: "user", text, reviewStatus: "unreviewed" });
    expect(discovery?.notes.map((n) => n.text)).toEqual([note]);
  });

  it("creates no Note when the Note is left blank", async () => {
    const userId = await createTestUser(database.db);
    const result = await capture(userId, "Walking after meals lowers blood sugar.", {
      note: "   ",
    });
    if (!result.ok) throw new Error(result.reason);
    expect((await getDiscovery(deps, userId, result.discoveryId ?? ""))?.notes).toEqual([]);
  });

  it("stores a capture sent twice only once", async () => {
    const userId = await createTestUser(database.db);
    const idempotencyKey = randomUUID();

    const first = await capture(userId, "Cold showers improve alertness.", { idempotencyKey });
    const replay = await capture(userId, "Cold showers improve alertness.", { idempotencyKey });

    expect(first).toMatchObject({ ok: true, created: true });
    expect(replay).toEqual({
      ok: true,
      discoveryId: first.ok ? first.discoveryId : "",
      created: false,
    });
    expect((await listDiscoveries(deps, userId)).discoveries).toHaveLength(1);
  });

  it("stores a capture once when both copies arrive at the same time", async () => {
    const userId = await createTestUser(database.db);
    const idempotencyKey = randomUUID();
    const results = await Promise.all([
      capture(userId, "Same thought", { idempotencyKey }),
      capture(userId, "Same thought", { idempotencyKey }),
    ]);
    expect(new Set(results.map((r) => (r.ok ? r.discoveryId : r.reason))).size).toBe(1);
    expect((await listDiscoveries(deps, userId)).discoveries).toHaveLength(1);
  });

  it("treats the same idempotency key from two users as two captures", async () => {
    const alice = await createTestUser(database.db);
    const bob = await createTestUser(database.db);
    const idempotencyKey = randomUUID();
    const a = await capture(alice, "Alice's idea", { idempotencyKey });
    const b = await capture(bob, "Bob's idea", { idempotencyKey });
    expect(a.ok && b.ok && a.discoveryId !== b.discoveryId).toBe(true);
  });

  it("refuses empty or oversized input and bad keys", async () => {
    const userId = await createTestUser(database.db);
    expect(await capture(userId, " \n ")).toEqual({ ok: false, reason: "text_empty" });
    expect(await capture(userId, "x".repeat(LIMITS.textLength + 1))).toEqual({
      ok: false,
      reason: "text_too_long",
    });
    expect(await capture(userId, "fine", { note: "x".repeat(LIMITS.noteLength + 1) })).toEqual({
      ok: false,
      reason: "note_too_long",
    });
    expect(await capture(userId, "fine", { idempotencyKey: "not-a-uuid" })).toEqual({
      ok: false,
      reason: "invalid_key",
    });
    expect((await listDiscoveries(deps, userId)).discoveries).toEqual([]);
  });

  it("lists Discoveries newest first, 30 at a time", async () => {
    const userId = await createTestUser(database.db);
    for (let i = 1; i <= 31; i++) {
      clock.advance(MINUTE);
      await capture(userId, `Idea ${String(i)}`);
    }

    const first = await listDiscoveries(deps, userId);
    expect(first.discoveries).toHaveLength(30);
    expect(first.discoveries[0]?.text).toBe("Idea 31");
    expect(first.discoveries[29]?.text).toBe("Idea 2");
    expect(first.nextCursor).not.toBeNull();

    const second = await listDiscoveries(deps, userId, { cursor: first.nextCursor ?? "" });
    expect(second.discoveries.map((d) => d.text)).toEqual(["Idea 1"]);
    expect(second.nextCursor).toBeNull();
  });

  it("pages correctly when Discoveries share a timestamp", async () => {
    const userId = await createTestUser(database.db);
    for (let i = 0; i < 35; i++) await capture(userId, `Same moment ${String(i)}`);

    const first = await listDiscoveries(deps, userId);
    const second = await listDiscoveries(deps, userId, { cursor: first.nextCursor ?? "" });
    const ids = [...first.discoveries, ...second.discoveries].map((d) => d.id);
    expect(ids).toHaveLength(35);
    expect(new Set(ids).size).toBe(35);
  });

  it("never shows one user's Discoveries to another", async () => {
    const alice = await createTestUser(database.db);
    const bob = await createTestUser(database.db);
    const result = await capture(alice, "Private to Alice", { note: "Alice's note" });
    if (!result.ok) throw new Error(result.reason);

    expect(await getDiscovery(deps, bob, result.discoveryId ?? "")).toBeNull();
    expect((await listDiscoveries(deps, bob)).discoveries).toEqual([]);
    expect((await listDiscoveries(deps, alice)).discoveries).toHaveLength(1);
  });

  it("ignores a malformed cursor instead of failing", async () => {
    const userId = await createTestUser(database.db);
    await capture(userId, "Something");
    expect((await listDiscoveries(deps, userId, { cursor: "garbage" })).discoveries).toHaveLength(
      1
    );
  });
});

describe("isSingleUrl", () => {
  it.each([
    ["https://example.com/article", true],
    ["  http://example.com  ", true],
    ["www.example.com/page", true],
    ["https://youtu.be/abc123", true],
    ["Read https://example.com later", false],
    ["Magnesium helps sleep", false],
    ["example.com", false],
    ["https://", false],
  ])("%j → %s", (input, expected) => {
    expect(isSingleUrl(input)).toBe(expected);
  });
});
