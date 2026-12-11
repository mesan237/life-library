import { randomUUID } from "node:crypto";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { is } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "../db/schema";
import { accounts, aiUsage, evaluations, evidence, sessions } from "../db/schema";
import {
  addNote,
  addTags,
  captureText,
  captureUrl,
  saveClaims,
  type LibraryDependencies,
} from "../library";
import { createExtractionRun, createSteps } from "../processing";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import { createTestUser } from "../testing/users";
import { EXPORT_EXCLUDED_TABLES, exportUserData, type UserExport } from "./index";

/** Where each user-owned table appears in the export. */
const EXPORTED_TABLES = {
  users: "account, settings",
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

  /** A library touching every kind of record, with `marker` in its texts. */
  async function seed(userId: string, marker: string) {
    const db = database.db;
    const captured = await captureText(library, userId, {
      text: `${marker} Morning light helps me wake up.`,
      note: `${marker} note at capture`,
      idempotencyKey: randomUUID(),
      source: { name: `${marker} Grandma`, kind: "person", url: "" },
    });
    if (!captured.ok || !captured.discoveryId) throw new Error("capture failed");
    const discoveryId = captured.discoveryId;
    clock.advance(60_000);
    await addNote(library, userId, discoveryId, `${marker} second note`);
    await addTags(library, userId, discoveryId, `${marker}-sleep, habits`);
    const [claimId] =
      (await saveClaims(library, userId, discoveryId, {
        language: "en",
        claims: [
          { text: `${marker} Morning light advances the body clock.`, riskLevel: "low" },
          { text: `${marker} It replaces sleep.`, riskLevel: "elevated" },
        ],
      })) ?? [];
    const evaluationId = randomUUID();
    await db.insert(evaluations).values({
      id: evaluationId,
      userId,
      claimId: claimId ?? "",
      status: "completed",
      verdict: "some_support",
      explanation: `${marker} explanation`,
      queries: ["morning light circadian"],
      model: "anthropic:claude-haiku-5-5",
      nextAttemptAt: clock.now(),
      createdAt: clock.now(),
      updatedAt: clock.now(),
      completedAt: clock.now(),
    });
    await db.insert(evidence).values({
      id: randomUUID(),
      userId,
      evaluationId,
      position: 0,
      provider: "openalex",
      providerId: `W${marker}`,
      title: `${marker} Light and the circadian clock`,
      authors: ["A. Author"],
      year: 2020,
      venue: "Journal",
      url: "https://example.org/paper",
      excerpt: "Bright light in the morning…",
      retrievedAt: clock.now(),
    });
    clock.advance(60_000);
    const url = await captureUrl(library, userId, {
      url: `https://example.org/${marker.toLowerCase()}/article`,
      note: "",
      transcript: "",
      idempotencyKey: randomUUID(),
    });
    if (!url.ok) throw new Error("URL capture failed");
    const usage = (createdAt: string, costUsd: number) => ({
      id: randomUUID(),
      userId,
      task: "summarize",
      model: "anthropic:claude-haiku-5-5",
      inputTokens: 100,
      outputTokens: 20,
      costUsd,
      outcome: "ok",
      createdAt: new Date(createdAt),
    });
    await db
      .insert(aiUsage)
      .values([
        usage("2026-11-30T23:00:00Z", 0.001),
        usage("2026-12-01T00:30:00Z", 0.002),
        usage("2026-12-10T10:00:00Z", 0.003),
      ]);
    // Secrets that must never be exported.
    await db.insert(accounts).values({
      id: randomUUID(),
      userId,
      accountId: userId,
      providerId: "credential",
      password: `${marker}-PASSWORD-HASH`,
      accessToken: `${marker}-ACCESS-TOKEN`,
    });
    await db.insert(sessions).values({
      id: randomUUID(),
      userId,
      token: `${marker}-SESSION-TOKEN`,
      expiresAt: new Date("2027-01-10T00:00:00Z"),
    });
    return { discoveryId, sourceId: url.sourceId };
  }

  let userA: string;
  let userB: string;
  let exported: UserExport;
  let seeded: { discoveryId: string; sourceId: string };

  beforeAll(async () => {
    userA = await createTestUser(database.db);
    userB = await createTestUser(database.db);
    seeded = await seed(userA, "ALPHA");
    await seed(userB, "BRAVO");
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
    expect(exported.settings).toEqual({ aiEnabled: true, preferredLanguage: "en" });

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
