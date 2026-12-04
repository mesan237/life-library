import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { captures } from "../db/schema";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import { createTestUser } from "../testing/users";
import {
  addNote,
  captureText,
  countByReviewStatus,
  deleteDiscovery,
  deleteNote,
  editNote,
  getDiscovery,
  LIMITS,
  listDiscoveries,
  setReviewStatus,
  type LibraryDependencies,
} from "./index";

const MINUTE = 60_000;

describe("library: Notes, review and deletion", () => {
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

  async function newDiscovery(userId: string, text = "An idea", note?: string) {
    clock.advance(MINUTE);
    const result = await captureText(deps, userId, { text, note, idempotencyKey: randomUUID() });
    if (!result.ok || !result.discoveryId) throw new Error("capture failed");
    return result.discoveryId;
  }

  describe("Notes", () => {
    it("adds, edits and deletes Notes, newest first", async () => {
      const userId = await createTestUser(database.db);
      const discoveryId = await newDiscovery(userId);

      const first = await addNote(deps, userId, discoveryId, "First thought");
      clock.advance(MINUTE);
      const second = await addNote(deps, userId, discoveryId, "Second thought");
      if (!first.ok || !second.ok) throw new Error("addNote failed");
      expect((await getDiscovery(deps, userId, discoveryId))?.notes.map((n) => n.text)).toEqual([
        "Second thought",
        "First thought",
      ]);

      clock.advance(MINUTE);
      expect(await editNote(deps, userId, first.noteId, "First thought, revised")).toEqual({
        ok: true,
      });
      const edited = (await getDiscovery(deps, userId, discoveryId))?.notes.find(
        (n) => n.id === first.noteId
      );
      expect(edited?.text).toBe("First thought, revised");
      expect(edited?.updatedAt.getTime()).toBeGreaterThan(edited?.createdAt.getTime() ?? Infinity);

      expect(await deleteNote(deps, userId, second.noteId)).toBe(true);
      expect((await getDiscovery(deps, userId, discoveryId))?.notes.map((n) => n.text)).toEqual([
        "First thought, revised",
      ]);
    });

    it("refuses empty and oversized Notes", async () => {
      const userId = await createTestUser(database.db);
      const discoveryId = await newDiscovery(userId);
      expect(await addNote(deps, userId, discoveryId, "  ")).toEqual({
        ok: false,
        reason: "text_empty",
      });
      expect(await addNote(deps, userId, discoveryId, "x".repeat(LIMITS.noteLength + 1))).toEqual({
        ok: false,
        reason: "text_too_long",
      });
      const note = await addNote(deps, userId, discoveryId, "ok");
      if (!note.ok) throw new Error(note.reason);
      expect(await editNote(deps, userId, note.noteId, "")).toEqual({
        ok: false,
        reason: "text_empty",
      });
    });

    it("never lets one user add to, change or delete another user's Notes", async () => {
      const alice = await createTestUser(database.db);
      const bob = await createTestUser(database.db);
      const discoveryId = await newDiscovery(alice, "Alice's idea", "Alice's note");
      const noteId = (await getDiscovery(deps, alice, discoveryId))?.notes[0]?.id ?? "";

      expect(await addNote(deps, bob, discoveryId, "Bob was here")).toEqual({
        ok: false,
        reason: "not_found",
      });
      expect(await editNote(deps, bob, noteId, "Bob was here")).toEqual({
        ok: false,
        reason: "not_found",
      });
      expect(await deleteNote(deps, bob, noteId)).toBe(false);
      expect((await getDiscovery(deps, alice, discoveryId))?.notes.map((n) => n.text)).toEqual([
        "Alice's note",
      ]);
    });
  });

  describe("review status", () => {
    it("starts unreviewed and moves freely between kept and archived", async () => {
      const userId = await createTestUser(database.db);
      const discoveryId = await newDiscovery(userId);
      const status = async () => (await getDiscovery(deps, userId, discoveryId))?.reviewStatus;

      expect(await status()).toBe("unreviewed");
      expect(await setReviewStatus(deps, userId, discoveryId, "kept")).toBe(true);
      expect(await status()).toBe("kept");
      await setReviewStatus(deps, userId, discoveryId, "archived");
      expect(await status()).toBe("archived");
      await setReviewStatus(deps, userId, discoveryId, "kept");
      expect(await status()).toBe("kept");
    });

    it("filters the Library by review status and counts each", async () => {
      const userId = await createTestUser(database.db);
      const kept = await newDiscovery(userId, "Kept one");
      const archived = await newDiscovery(userId, "Archived one");
      await newDiscovery(userId, "New one");
      await setReviewStatus(deps, userId, kept, "kept");
      await setReviewStatus(deps, userId, archived, "archived");

      const texts = async (reviewStatus?: "unreviewed" | "kept" | "archived") =>
        (await listDiscoveries(deps, userId, { reviewStatus })).discoveries.map((d) => d.text);
      expect(await texts("unreviewed")).toEqual(["New one"]);
      expect(await texts("kept")).toEqual(["Kept one"]);
      expect(await texts("archived")).toEqual(["Archived one"]);
      expect(await texts()).toEqual(["New one", "Archived one", "Kept one"]);
      expect(await countByReviewStatus(deps, userId)).toEqual({
        unreviewed: 1,
        kept: 1,
        archived: 1,
      });
    });

    it("never lets one user change another user's review status", async () => {
      const alice = await createTestUser(database.db);
      const bob = await createTestUser(database.db);
      const discoveryId = await newDiscovery(alice);
      expect(await setReviewStatus(deps, bob, discoveryId, "archived")).toBe(false);
      expect((await getDiscovery(deps, alice, discoveryId))?.reviewStatus).toBe("unreviewed");
      expect(await countByReviewStatus(deps, bob)).toEqual({ unreviewed: 0, kept: 0, archived: 0 });
    });
  });

  describe("deleting a Discovery", () => {
    it("removes it and its Notes but keeps the Capture", async () => {
      const userId = await createTestUser(database.db);
      const discoveryId = await newDiscovery(userId, "To delete", "Its note");
      const noteId = (await getDiscovery(deps, userId, discoveryId))?.notes[0]?.id ?? "";

      expect(await deleteDiscovery(deps, userId, discoveryId)).toBe(true);

      expect(await getDiscovery(deps, userId, discoveryId)).toBeNull();
      expect((await listDiscoveries(deps, userId)).discoveries).toEqual([]);
      expect(await editNote(deps, userId, noteId, "still here?")).toEqual({
        ok: false,
        reason: "not_found",
      });
      const kept = await database.db.select().from(captures).where(eq(captures.userId, userId));
      expect(kept.map((c) => c.text)).toEqual(["To delete"]);
    });

    it("does not bring a deleted Discovery back when its capture is replayed", async () => {
      const userId = await createTestUser(database.db);
      const idempotencyKey = randomUUID();
      const first = await captureText(deps, userId, { text: "Offline idea", idempotencyKey });
      if (!first.ok || !first.discoveryId) throw new Error("capture failed");
      await deleteDiscovery(deps, userId, first.discoveryId);

      const replay = await captureText(deps, userId, { text: "Offline idea", idempotencyKey });
      expect(replay).toEqual({ ok: true, discoveryId: null, created: false });
      expect((await listDiscoveries(deps, userId)).discoveries).toEqual([]);
    });

    it("never lets one user delete another user's Discovery", async () => {
      const alice = await createTestUser(database.db);
      const bob = await createTestUser(database.db);
      const discoveryId = await newDiscovery(alice);
      expect(await deleteDiscovery(deps, bob, discoveryId)).toBe(false);
      expect(await getDiscovery(deps, alice, discoveryId)).not.toBeNull();
    });
  });
});
