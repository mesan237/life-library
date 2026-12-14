import { randomUUID } from "node:crypto";
import { eq, isNull } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { is } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as schema from "../db/schema";
import {
  accountDeletions,
  accounts,
  aiUsage,
  captures,
  categories,
  claims,
  discoveries,
  discoveryTags,
  evaluations,
  evidence,
  extractionRuns,
  practices,
  practiceSchedules,
  experiments,
  completions,
  routines,
  pushSubscriptions,
  practiceSuggestionSets,
  discoveryEmbeddings,
  libraryQuestions,
  invitations,
  notes,
  processingSteps,
  sessions,
  sources,
  tags,
  users,
} from "../db/schema";
import { requestEvaluation, runEvaluation } from "../evaluation";
import { captureText, type LibraryDependencies } from "../library";
import {
  createExtractionRun,
  createSteps,
  getProcessing,
  runExtraction,
  runStep,
  type ProcessingDependencies,
} from "../processing";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createFakeFetcher, type FakeFetcher } from "../testing/fake-fetcher";
import { createFakeMailer, type FakeMailer } from "../testing/fake-mailer";
import { createFakeModel, type FakeModel } from "../testing/fake-model";
import { createFakeQueue } from "../testing/fake-queue";
import { createFakeSearch, type FakeSearch } from "../testing/fake-search";
import { seedLibrary } from "../testing/seed-library";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import { createTestUser } from "../testing/users";
import {
  cancelDeletion,
  exportUserData,
  getDeletionSchedule,
  purgeDueAccounts,
  scheduleDeletion,
} from "./index";

const DAY = 24 * 60 * 60_000;

/** Every table holding a user's rows, besides users itself and ai_usage (kept without a user). */
const OWNED = {
  captures,
  categories,
  sources,
  discoveries,
  notes,
  tags,
  discovery_tags: discoveryTags,
  claims,
  processing_steps: processingSteps,
  evaluations,
  evidence,
  extraction_runs: extractionRuns,
  sessions,
  accounts,
  account_deletions: accountDeletions,
  practices,
  practice_schedules: practiceSchedules,
  experiments,
  completions,
  routines,
  push_subscriptions: pushSubscriptions,
  practice_suggestion_sets: practiceSuggestionSets,
  discovery_embeddings: discoveryEmbeddings,
  library_questions: libraryQuestions,
};

describe("account: deletion", () => {
  let database: TestDatabase;
  let clock: FakeClock;
  let mailer: FakeMailer;
  let model: FakeModel;
  let search: FakeSearch;
  let fetcher: FakeFetcher;
  let library: LibraryDependencies;
  let processing: ProcessingDependencies;

  beforeAll(async () => {
    database = await createTestDatabase();
    clock = createFakeClock(new Date("2026-12-11T09:00:00Z"));
    mailer = createFakeMailer();
    model = createFakeModel();
    search = createFakeSearch();
    fetcher = createFakeFetcher();
    library = {
      db: database.db,
      clock,
      onDiscoveryCreated: (tx, created) => createSteps(tx, created, clock.now()),
      onUrlCaptured: async (tx, created) => {
        await createExtractionRun(tx, created, clock.now());
      },
    };
    processing = {
      db: database.db,
      clock,
      provider: model,
      models: { model: "anthropic:claude-haiku-5-5" },
      limits: { userMonthlyBudgetUsd: 1, globalMonthlyCapUsd: 8 },
      queue: createFakeQueue(),
      search,
      fetcher,
    };
  });

  beforeEach(() => {
    clock.set(new Date("2026-12-11T09:00:00Z"));
    mailer.sent.length = 0;
  });

  afterAll(async () => {
    await database.close();
  });

  const deps = () => ({ db: database.db, clock, mailer });

  async function addSession(userId: string) {
    await database.db.insert(sessions).values({
      id: randomUUID(),
      userId,
      token: randomUUID(),
      expiresAt: new Date("2027-01-10T00:00:00Z"),
    });
  }

  const countOf = (userId: string) =>
    Promise.all(
      Object.entries(OWNED).map(
        async ([name, table]) =>
          [name, await database.db.$count(table, eq(table.userId, userId))] as const
      )
    );

  it("schedules the purge 14 days ahead, signs out every device and emails a confirmation", async () => {
    const userId = await createTestUser(database.db);
    await addSession(userId);
    await addSession(userId);

    const scheduledFor = await scheduleDeletion(deps(), userId);

    expect(scheduledFor).toEqual(new Date("2026-12-25T09:00:00Z"));
    expect(await getDeletionSchedule(database.db, userId)).toEqual(scheduledFor);
    expect(await database.db.$count(sessions, eq(sessions.userId, userId))).toBe(0);
    expect(mailer.sent).toEqual([
      expect.objectContaining({
        kind: "account_deletion_scheduled",
        to: `${userId}@example.com`,
        text: expect.stringContaining("25 December 2026") as unknown,
      }),
    ]);
  });

  it("cancels during the grace period, and can be scheduled again later", async () => {
    const userId = await createTestUser(database.db);
    await scheduleDeletion(deps(), userId);

    clock.advance(3 * DAY);
    expect(await cancelDeletion(deps(), userId)).toBe(true);
    expect(await getDeletionSchedule(database.db, userId)).toBeNull();
    expect(await cancelDeletion(deps(), userId)).toBe(false);

    const again = await scheduleDeletion(deps(), userId);
    expect(again).toEqual(new Date("2026-12-28T09:00:00Z"));
    expect(await getDeletionSchedule(database.db, userId)).toEqual(again);
  });

  it("runs no AI work for an account scheduled for deletion", async () => {
    const userId = await createTestUser(database.db);
    await seedLibrary({ library, clock }, userId, "GRACE");
    const captured = await captureText(library, userId, {
      text: "Cold water wakes me up.",
      idempotencyKey: randomUUID(),
    });
    if (!captured.ok || !captured.discoveryId) throw new Error("capture failed");
    const before = await exportUserData(database.db, userId, clock.now());
    const claimId = before?.claims[0]?.id ?? "";
    const runId = before?.extractionRuns[0]?.id ?? "";

    await scheduleDeletion(deps(), userId);

    const steps = (await getProcessing(processing, userId, captured.discoveryId))?.steps ?? [];
    for (const step of steps) await runStep(processing, step.id);
    expect(
      (await getProcessing(processing, userId, captured.discoveryId))?.steps.map((s) => [
        s.status,
        s.reason,
      ])
    ).toEqual(Array(3).fill(["skipped", "account_deletion"]));

    const requested = await requestEvaluation(processing, userId, claimId);
    if (!requested.ok) throw new Error(requested.reason);
    await runEvaluation(processing, requested.evaluationId);
    const [evaluation] = await database.db
      .select({ status: evaluations.status, reason: evaluations.reason })
      .from(evaluations)
      .where(eq(evaluations.id, requested.evaluationId));
    expect(evaluation).toEqual({ status: "skipped", reason: "account_deletion" });

    await runExtraction(processing, runId);
    const [run] = await database.db
      .select({ status: extractionRuns.status, reason: extractionRuns.reason })
      .from(extractionRuns)
      .where(eq(extractionRuns.id, runId));
    expect(run).toEqual({ status: "skipped", reason: "account_deletion" });

    // Nothing was sent to the model, the evidence APIs or any website.
    expect(model.requests).toEqual([]);
    expect(search.calls).toEqual([]);
    expect(fetcher.urls).toEqual([]);
  });

  it("purges the account and everything it owns after 14 days, and nobody else's", async () => {
    const userA = await createTestUser(database.db);
    const userB = await createTestUser(database.db);
    const userC = await createTestUser(database.db);
    await seedLibrary({ library, clock }, userA, "ALPHA");
    await seedLibrary({ library, clock }, userB, "BRAVO");
    await seedLibrary({ library, clock }, userC, "CHARLIE");
    const invitationId = randomUUID();
    const usedAt = clock.now();
    await database.db.insert(invitations).values({
      id: invitationId,
      code: `CODE-${randomUUID()}`,
      usedAt,
      usedByUserId: userA,
    });
    const usageOfA = await database.db.$count(aiUsage, eq(aiUsage.userId, userA));
    const anonymousBefore = await database.db.$count(aiUsage, isNull(aiUsage.userId));

    // Earlier tests in this file scheduled deletions too: only A and C count here.
    await database.db.delete(accountDeletions);
    clock.set(new Date("2026-12-11T09:00:00Z")); // Seeding moved the clock on.
    await scheduleDeletion(deps(), userA);
    await scheduleDeletion(deps(), userC);
    clock.advance(DAY);
    await cancelDeletion(deps(), userC); // C changed their mind.
    const exportOfB = await exportUserData(database.db, userB, new Date(0));

    clock.set(new Date("2026-12-25T08:59:00Z")); // One minute before the end.
    expect(await purgeDueAccounts(deps())).toBe(0);
    expect(await database.db.$count(users, eq(users.id, userA))).toBe(1);

    clock.set(new Date("2026-12-25T09:01:00Z"));
    expect(await purgeDueAccounts(deps())).toBe(1);

    // Nothing of A remains.
    expect(await database.db.$count(users, eq(users.id, userA))).toBe(0);
    expect(Object.fromEntries(await countOf(userA))).toEqual(
      Object.fromEntries(Object.keys(OWNED).map((name) => [name, 0]))
    );
    expect(await database.db.$count(aiUsage, eq(aiUsage.userId, userA))).toBe(0);
    // A's AI usage stays, without a user, so this month's global spending still counts it.
    expect(await database.db.$count(aiUsage, isNull(aiUsage.userId))).toBe(
      anonymousBefore + usageOfA
    );
    // The invitation A used stays used, no longer pointing at anyone.
    expect(
      await database.db
        .select({ usedAt: invitations.usedAt, usedByUserId: invitations.usedByUserId })
        .from(invitations)
        .where(eq(invitations.id, invitationId))
    ).toEqual([{ usedAt, usedByUserId: null }]);

    // B is untouched, and C, who cancelled, keeps everything.
    expect(await exportUserData(database.db, userB, new Date(0))).toEqual(exportOfB);
    // (Scheduling signed C out, so C has no sessions until the next sign-in.)
    expect((await countOf(userC)).filter(([name, n]) => n === 0 && name !== "sessions")).toEqual(
      []
    );
    expect(await purgeDueAccounts(deps())).toBe(0);
  });

  it("lists every table that holds a user's rows", () => {
    const userTables = Object.values(schema as Record<string, unknown>)
      .flatMap((value) => (is(value, PgTable) ? [getTableConfig(value)] : []))
      .filter(({ columns }) => columns.some((c) => c.name === "userId" || c.name === "user_id"))
      .map(({ name }) => name)
      .sort();
    expect(userTables).toEqual([...Object.keys(OWNED), "ai_usage"].sort());
  });
});
