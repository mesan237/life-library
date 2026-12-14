import { randomUUID } from "node:crypto";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { is } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "../db/schema";
import type { LibraryDependencies } from "../library";
import { createExtractionRun, createSteps } from "../processing";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import { seedLibrary } from "../testing/seed-library";
import { createTestUser } from "../testing/users";
import { EXPORT_EXCLUDED_TABLES, exportUserData, type UserExport } from "./index";

/** Where each user-owned table appears in the export. */
const EXPORTED_TABLES = {
  users: "account, settings",
  account_deletions: "account.deletion",
  captures: "captures",
  sources: "sources",
  categories: "categories",
  tags: "tags",
  discoveries: "discoveries",
  discovery_tags: "discoveries[].tagIds",
  notes: "notes",
  claims: "claims",
  processing_steps: "processingSteps",
  extraction_runs: "extractionRuns",
  evaluations: "evaluations",
  evidence: "evidence",
  ai_usage: "aiUsage.byMonth",
  practices: "practices",
  practice_schedules: "practices[].schedules",
  experiments: "experiments",
  completions: "completions",
  routines: "routines",
  push_subscriptions: "pushSubscriptions",
  practice_suggestion_sets: "practiceSuggestions",
  library_questions: "libraryQuestions",
};

describe("account: data export", () => {
  let database: TestDatabase;
  let clock: FakeClock;
  let library: LibraryDependencies;

  beforeAll(async () => {
    database = await createTestDatabase();
    clock = createFakeClock(new Date("2026-12-11T09:00:00Z"));
    library = {
      db: database.db,
      clock,
      onDiscoveryCreated: (tx, created) => createSteps(tx, created, clock.now()),
      onUrlCaptured: async (tx, created) => {
        await createExtractionRun(tx, created, clock.now());
      },
    };
  });

  afterAll(async () => {
    await database.close();
  });

  let userA: string;
  let userB: string;
  let exported: UserExport;
  let seeded: { discoveryId: string; sourceId: string };

  beforeAll(async () => {
    userA = await createTestUser(database.db);
    userB = await createTestUser(database.db);
    seeded = await seedLibrary({ library, clock }, userA, "ALPHA");
    await seedLibrary({ library, clock }, userB, "BRAVO");
    clock.set(new Date("2026-12-11T09:00:00Z"));
    const result = await exportUserData(database.db, userA, clock.now());
    if (!result) throw new Error("no export");
    exported = result;
  });

  it("has a format, a version and the export date", () => {
    expect(exported).toMatchObject({
      format: "life-library-export",
      formatVersion: 1,
      exportedAt: "2026-12-11T09:00:00.000Z",
    });
  });

  it("contains every record the user owns", () => {
    expect(exported.account).toMatchObject({
      id: userA,
      email: `${userA}@example.com`,
      signInMethods: [{ provider: "credential" }],
    });
    expect(exported.settings).toEqual({
      aiEnabled: true,
      preferredLanguage: "en",
      timeZone: null,
      experimentLimit: 3,
      reminderTime: null,
    });

    expect(exported.captures.map((c) => c.kind)).toEqual(["text", "url"]);
    expect(exported.captures[0]).toMatchObject({
      text: "ALPHA Morning light helps me wake up.",
      note: "ALPHA note at capture",
    });
    expect(exported.sources.map((s) => s.name).sort()).toEqual([
      "ALPHA Grandma",
      "https://example.org/alpha/article",
    ]);
    expect(exported.categories).toHaveLength(9);
    expect(exported.tags.map((t) => t.name)).toEqual(["alpha-sleep", "habits"]);

    const [discovery] = exported.discoveries;
    expect(exported.discoveries).toHaveLength(1);
    expect(discovery).toMatchObject({ id: seeded.discoveryId, language: "en" });
    expect(discovery?.tagIds).toEqual(exported.tags.map((t) => t.id).sort());
    expect(exported.categories.map((c) => c.id)).toContain(discovery?.categoryId);

    expect(exported.notes.map((n) => n.text)).toEqual([
      "ALPHA note at capture",
      "ALPHA second note",
    ]);
    expect(exported.claims.map((c) => [c.position, c.riskLevel])).toEqual([
      [0, "low"],
      [1, "elevated"],
    ]);
    expect(exported.processingSteps.map((s) => s.kind).sort()).toEqual([
      "categorization",
      "claims",
      "summary",
    ]);
    expect(exported.extractionRuns).toEqual([
      expect.objectContaining({ sourceId: seeded.sourceId, kind: "first", status: "pending" }),
    ]);
    expect(exported.evaluations).toEqual([
      expect.objectContaining({
        claimId: exported.claims[0]?.id,
        verdict: "some_support",
        explanation: "ALPHA explanation",
      }),
    ]);
    expect(exported.evidence).toEqual([
      expect.objectContaining({
        evaluationId: exported.evaluations[0]?.id,
        title: "ALPHA Light and the circadian clock",
      }),
    ]);
    expect(exported.practices).toEqual([
      expect.objectContaining({
        discoveryId: seeded.discoveryId,
        kind: "habit",
        title: "ALPHA Go outside after waking",
        why: "ALPHA why",
        state: "experimenting",
        schedules: [{ weekdays: [1, 2, 3, 4, 5], validFrom: "2026-12-11" }],
      }),
    ]);
    expect(exported.experiments).toEqual([
      expect.objectContaining({ practiceId: exported.practices[0]?.id, outcome: null }),
    ]);
    expect(exported.routines).toEqual([
      expect.objectContaining({ name: "ALPHA Mornings", position: 1 }),
    ]);
    expect(exported.practices[0]).toMatchObject({
      routineId: exported.routines[0]?.id,
      routinePosition: 1,
    });
    expect(exported.pushSubscriptions).toEqual([
      { endpoint: "https://push.example/ALPHA", createdAt: expect.any(Date) as unknown },
    ]);
    expect(exported.completions).toEqual([
      expect.objectContaining({ practiceId: exported.practices[0]?.id, localDate: "2026-12-11" }),
    ]);
  });

  it("gives AI usage totals per calendar month in UTC", () => {
    expect(exported.aiUsage.byMonth).toEqual([
      { month: "2026-11", calls: 1, inputTokens: 100, outputTokens: 20, costUsd: 0.001 },
      { month: "2026-12", calls: 2, inputTokens: 200, outputTokens: 40, costUsd: 0.005 },
    ]);
  });

  it("holds no other user's data and no secrets", () => {
    const file = JSON.stringify(exported);
    expect(file).not.toContain("BRAVO");
    expect(file).not.toContain("bravo");
    expect(file).not.toContain(userB);
    expect(file).not.toContain("PASSWORD-HASH");
    expect(file).not.toContain("ACCESS-TOKEN");
    expect(file).not.toContain("SESSION-TOKEN");
    expect(file).not.toContain("searchDocument");
    expect(file).not.toContain("idempotencyKey");
    expect(file).not.toContain("PUSH-KEY");
  });

  it("returns nothing for an unknown user", async () => {
    expect(await exportUserData(database.db, randomUUID(), clock.now())).toBeNull();
  });

  it("covers every table that holds user data (a new table must be exported or excluded)", () => {
    const userTables = Object.values(schema as Record<string, unknown>)
      .flatMap((value) => (is(value, PgTable) ? [getTableConfig(value)] : []))
      .filter(
        ({ name, columns }) =>
          name === "users" || columns.some((c) => c.name === "userId" || c.name === "user_id")
      )
      .map(({ name }) => name)
      .sort();
    expect(userTables).toEqual(
      [...Object.keys(EXPORTED_TABLES), ...Object.keys(EXPORT_EXCLUDED_TABLES)].sort()
    );
  });
});
