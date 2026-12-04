import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MIGRATIONS_FOLDER } from "../db";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import { createTestUser } from "../testing/users";
import {
  addCategory,
  addTags,
  captureText,
  deleteCategory,
  deleteDiscovery,
  getCategory,
  getDiscovery,
  listCategories,
  listDiscoveries,
  listTags,
  removeTag,
  renameCategory,
  setDiscoveryCategory,
  TAG_LIMITS,
  type LibraryDependencies,
} from "./index";

const MINUTE = 60_000;

const DEFAULTS_IN_ORDER = [
  "Exercise",
  "Learning",
  "Mental health",
  "Money",
  "Nutrition",
  "Productivity",
  "Relationships",
  "Sleep",
  "Uncategorized",
];

describe("library: Categories and Tags", () => {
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

  async function newDiscovery(userId: string, text = "An idea") {
    clock.advance(MINUTE);
    const result = await captureText(deps, userId, { text, idempotencyKey: randomUUID() });
    if (!result.ok || !result.discoveryId) throw new Error("capture failed");
    return result.discoveryId;
  }

  async function categoryId(userId: string, name: string) {
    const category = (await listCategories(deps, userId)).find((c) => c.name === name);
    if (!category) throw new Error(`no Category ${name}`);
    return category.id;
  }

  describe("Categories", () => {
    it("gives a new account the default Categories, alphabetical with Uncategorized last", async () => {
      const userId = await createTestUser(database.db);
      const list = await listCategories(deps, userId);
      expect(list.map((c) => c.name)).toEqual(DEFAULTS_IN_ORDER);
      expect(list.filter((c) => c.isUncategorized).map((c) => c.name)).toEqual(["Uncategorized"]);
      expect(list.every((c) => c.discoveryCount === 0)).toBe(true);
    });

    it("files new Discoveries under Uncategorized", async () => {
      const userId = await createTestUser(database.db);
      const discoveryId = await newDiscovery(userId);
      const discovery = await getDiscovery(deps, userId, discoveryId);
      expect(discovery?.category).toMatchObject({ name: "Uncategorized", isUncategorized: true });
      const page = await listDiscoveries(deps, userId);
      expect(page.discoveries[0]?.category.name).toBe("Uncategorized");
    });

    it("adds Categories with tidied names, unique per user ignoring case", async () => {
      const userId = await createTestUser(database.db);
      const added = await addCategory(deps, userId, "  Home   cooking ");
      expect(added.ok).toBe(true);
      expect((await listCategories(deps, userId)).map((c) => c.name)).toContain("Home cooking");

      expect(await addCategory(deps, userId, "home COOKING")).toEqual({
        ok: false,
        reason: "name_taken",
      });
      expect(await addCategory(deps, userId, "sleep")).toEqual({ ok: false, reason: "name_taken" });
      expect(await addCategory(deps, userId, "uncategorized")).toEqual({
        ok: false,
        reason: "name_taken",
      });
      expect(await addCategory(deps, userId, "   ")).toEqual({ ok: false, reason: "name_empty" });
      expect(await addCategory(deps, userId, "x".repeat(51))).toEqual({
        ok: false,
        reason: "name_too_long",
      });
    });

    it("renames a Category, but never Uncategorized", async () => {
      const userId = await createTestUser(database.db);
      const sleep = await categoryId(userId, "Sleep");
      expect(await renameCategory(deps, userId, sleep, "Rest")).toEqual({ ok: true });
      expect((await getCategory(deps, userId, sleep))?.name).toBe("Rest");

      // Changing only the case of its own name is allowed.
      expect(await renameCategory(deps, userId, sleep, "REST")).toEqual({ ok: true });
      expect(await renameCategory(deps, userId, sleep, "money")).toEqual({
        ok: false,
        reason: "name_taken",
      });
      expect(await renameCategory(deps, userId, sleep, "")).toEqual({
        ok: false,
        reason: "name_empty",
      });

      const uncategorized = await categoryId(userId, "Uncategorized");
      expect(await renameCategory(deps, userId, uncategorized, "Misc")).toEqual({
        ok: false,
        reason: "uncategorized",
      });
      expect(await renameCategory(deps, userId, randomUUID(), "Misc")).toEqual({
        ok: false,
        reason: "not_found",
      });
    });

    it("deletes a Category after moving its Discoveries to Uncategorized", async () => {
      const userId = await createTestUser(database.db);
      const sleep = await categoryId(userId, "Sleep");
      const first = await newDiscovery(userId, "Dark room");
      const second = await newDiscovery(userId, "Cool room");
      const other = await newDiscovery(userId, "Walk daily");
      await setDiscoveryCategory(deps, userId, first, sleep);
      await setDiscoveryCategory(deps, userId, second, sleep);
      await setDiscoveryCategory(deps, userId, other, await categoryId(userId, "Exercise"));
      expect((await getCategory(deps, userId, sleep))?.discoveryCount).toBe(2);

      expect(await deleteCategory(deps, userId, sleep)).toEqual({ ok: true, moved: 2 });

      const list = await listCategories(deps, userId);
      expect(list.map((c) => c.name)).not.toContain("Sleep");
      expect(list.find((c) => c.isUncategorized)?.discoveryCount).toBe(2);
      expect((await getDiscovery(deps, userId, first))?.category.name).toBe("Uncategorized");
      expect((await getDiscovery(deps, userId, other))?.category.name).toBe("Exercise");
    });

    it("never deletes Uncategorized", async () => {
      const userId = await createTestUser(database.db);
      const uncategorized = await categoryId(userId, "Uncategorized");
      expect(await deleteCategory(deps, userId, uncategorized)).toEqual({
        ok: false,
        reason: "uncategorized",
      });
      expect(await deleteCategory(deps, userId, randomUUID())).toEqual({
        ok: false,
        reason: "not_found",
      });
    });

    it("changes a Discovery's Category", async () => {
      const userId = await createTestUser(database.db);
      const discoveryId = await newDiscovery(userId);
      const money = await categoryId(userId, "Money");
      expect(await setDiscoveryCategory(deps, userId, discoveryId, money)).toEqual({ ok: true });
      expect((await getDiscovery(deps, userId, discoveryId))?.category.name).toBe("Money");
      expect(await setDiscoveryCategory(deps, userId, randomUUID(), money)).toEqual({
        ok: false,
        reason: "discovery_not_found",
      });
      expect(await setDiscoveryCategory(deps, userId, discoveryId, randomUUID())).toEqual({
        ok: false,
        reason: "category_not_found",
      });
    });
  });

  describe("Tags", () => {
    it("trims, lower-cases and de-duplicates Tags, any number per Discovery", async () => {
      const userId = await createTestUser(database.db);
      const discoveryId = await newDiscovery(userId);

      expect(await addTags(deps, userId, discoveryId, "  Magnesium  ")).toEqual({
        ok: true,
        tags: ["magnesium"],
      });
      expect(
        await addTags(deps, userId, discoveryId, "MAGNESIUM, Sleep  Hygiene,, sommeil, Sommeil")
      ).toEqual({ ok: true, tags: ["magnesium", "sleep hygiene", "sommeil"] });

      const many = Array.from({ length: 25 }, (_, i) => `tag ${String(i)}`).join(",");
      const result = await addTags(deps, userId, discoveryId, many);
      expect(result.ok && result.tags.length).toBe(28);
    });

    it("treats composed and decomposed accents as the same Tag", async () => {
      const userId = await createTestUser(database.db);
      const discoveryId = await newDiscovery(userId);
      await addTags(deps, userId, discoveryId, "Énergie");
      const result = await addTags(deps, userId, discoveryId, "Énergie");
      expect(result).toEqual({ ok: true, tags: ["énergie"] });
    });

    it("rejects empty and over-long Tags", async () => {
      const userId = await createTestUser(database.db);
      const discoveryId = await newDiscovery(userId);
      expect(await addTags(deps, userId, discoveryId, " , ")).toEqual({
        ok: false,
        reason: "tag_empty",
      });
      expect(
        await addTags(deps, userId, discoveryId, "ok, " + "x".repeat(TAG_LIMITS.nameLength + 1))
      ).toEqual({ ok: false, reason: "tag_too_long" });
      expect((await getDiscovery(deps, userId, discoveryId))?.tags).toEqual([]);
    });

    it("removes a Tag from one Discovery only, and shares Tags across Discoveries", async () => {
      const userId = await createTestUser(database.db);
      const first = await newDiscovery(userId, "One");
      const second = await newDiscovery(userId, "Two");
      await addTags(deps, userId, first, "sleep, focus");
      await addTags(deps, userId, second, "sleep");
      expect(await listTags(deps, userId)).toEqual([
        { name: "sleep", discoveryCount: 2 },
        { name: "focus", discoveryCount: 1 },
      ]);

      expect(await removeTag(deps, userId, first, "Sleep")).toBe(true);
      expect(await removeTag(deps, userId, first, "sleep")).toBe(false);
      expect((await getDiscovery(deps, userId, first))?.tags).toEqual(["focus"]);
      expect((await getDiscovery(deps, userId, second))?.tags).toEqual(["sleep"]);
    });

    it("drops a deleted Discovery's Tag links", async () => {
      const userId = await createTestUser(database.db);
      const discoveryId = await newDiscovery(userId);
      await addTags(deps, userId, discoveryId, "gone");
      await deleteDiscovery(deps, userId, discoveryId);
      expect(await listTags(deps, userId)).toEqual([]);
    });
  });

  describe("isolation between users", () => {
    it("keeps each user's Categories and Tags to themselves", async () => {
      const alice = await createTestUser(database.db);
      const bob = await createTestUser(database.db);
      const aliceDiscovery = await newDiscovery(alice);
      const bobDiscovery = await newDiscovery(bob);
      const aliceSleep = await categoryId(alice, "Sleep");
      const bobSleep = await categoryId(bob, "Sleep");

      // Same names are fine for different users.
      expect((await addCategory(deps, alice, "Travel")).ok).toBe(true);
      expect((await addCategory(deps, bob, "Travel")).ok).toBe(true);

      // Bob cannot touch Alice's Categories or Discoveries.
      expect(await renameCategory(deps, bob, aliceSleep, "Mine")).toEqual({
        ok: false,
        reason: "not_found",
      });
      expect(await deleteCategory(deps, bob, aliceSleep)).toEqual({
        ok: false,
        reason: "not_found",
      });
      expect(await getCategory(deps, bob, aliceSleep)).toBeNull();
      expect(await setDiscoveryCategory(deps, bob, bobDiscovery, aliceSleep)).toEqual({
        ok: false,
        reason: "category_not_found",
      });
      expect(await setDiscoveryCategory(deps, bob, aliceDiscovery, bobSleep)).toEqual({
        ok: false,
        reason: "discovery_not_found",
      });
      expect(await addTags(deps, bob, aliceDiscovery, "intruder")).toEqual({
        ok: false,
        reason: "not_found",
      });

      await setDiscoveryCategory(deps, alice, aliceDiscovery, aliceSleep);
      await addTags(deps, alice, aliceDiscovery, "private");
      expect(await removeTag(deps, bob, aliceDiscovery, "private")).toBe(false);
      expect((await getDiscovery(deps, alice, aliceDiscovery))?.tags).toEqual(["private"]);
      expect(await listTags(deps, bob)).toEqual([]);
      expect((await getCategory(deps, bob, bobSleep))?.discoveryCount).toBe(0);

      // Deleting Bob's Sleep moves none of Alice's Discoveries.
      expect(await deleteCategory(deps, bob, bobSleep)).toEqual({ ok: true, moved: 0 });
      expect((await getDiscovery(deps, alice, aliceDiscovery))?.category.name).toBe("Sleep");
    });
  });
});

describe("migration 0003 on an existing database", () => {
  it("gives accounts created earlier the defaults and files their Discoveries under Uncategorized", async () => {
    const client = new PGlite({ extensions: { unaccent } });
    const journal = JSON.parse(
      readFileSync(join(MIGRATIONS_FOLDER, "meta", "_journal.json"), "utf8")
    ) as { entries: Array<{ tag: string }> };
    const apply = async (tag: string) => {
      const sqlText = readFileSync(join(MIGRATIONS_FOLDER, `${tag}.sql`), "utf8");
      for (const statement of sqlText.split("--> statement-breakpoint")) {
        if (statement.trim()) await client.exec(statement);
      }
    };
    const tags = journal.entries.map((entry) => entry.tag);
    const index = tags.findIndex((tag) => tag.startsWith("0003_"));
    for (const tag of tags.slice(0, index)) await apply(tag);

    await client.exec(`
      insert into users (id, name, email, disclosure_accepted_at) values ('u1', '', 'u1@example.com', now());
      insert into captures (id, user_id, kind, text, idempotency_key, created_at)
        values ('c1', 'u1', 'text', 'Old idea', 'k1', now());
      insert into discoveries (id, user_id, capture_id, created_at) values ('d1', 'u1', 'c1', now());
    `);
    await apply(tags[index] ?? "");

    const names = await client.query<{ name: string }>(
      "select name from categories where user_id = 'u1' order by name"
    );
    expect(names.rows.map((row) => row.name).sort()).toEqual([...DEFAULTS_IN_ORDER].sort());
    const filed = await client.query<{ name: string }>(
      "select c.name from discoveries d join categories c on c.id = d.category_id where d.id = 'd1'"
    );
    expect(filed.rows).toEqual([{ name: "Uncategorized" }]);
    await client.close();
  });
});
