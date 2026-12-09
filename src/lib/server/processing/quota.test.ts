import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getQuotaStatus, parseAiLimits } from "../ai";
import { aiUsage } from "../db/schema";
import { addNote, captureText, getDiscovery, type LibraryDependencies } from "../library";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createFakeModel, type FakeModel } from "../testing/fake-model";
import { createFakeFetcher } from "../testing/fake-fetcher";
import { createFakeQueue, type FakeQueue } from "../testing/fake-queue";
import { createFakeSearch } from "../testing/fake-search";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import { createTestUser } from "../testing/users";
import {
  createSteps,
  getProcessing,
  retryStep,
  runStep,
  sweep,
  type ProcessingDependencies,
  type StepKind,
} from "./index";

const SUMMARY = "This idea says a dark, cool bedroom helps people fall asleep faster.";
const BUDGET = 1;
const CAP = 8;

describe("quotas and the global cap", () => {
  let database: TestDatabase;
  let clock: FakeClock;
  let model: FakeModel;
  let queue: FakeQueue;
  let deps: ProcessingDependencies;
  let library: LibraryDependencies;

  beforeAll(async () => {
    database = await createTestDatabase();
    clock = createFakeClock();
    model = createFakeModel();
    queue = createFakeQueue();
    deps = {
      db: database.db,
      clock,
      provider: model,
      models: { model: "anthropic:claude-haiku-5-5" },
      limits: { userMonthlyBudgetUsd: BUDGET, globalMonthlyCapUsd: CAP },
      queue,
      search: createFakeSearch(),
      fetcher: createFakeFetcher(),
    };
    library = {
      db: database.db,
      clock,
      onDiscoveryCreated: (tx, created) => createSteps(tx, created, clock.now()),
    };
  });

  beforeEach(async () => {
    // Every test starts mid-December with no spending this month.
    clock.set(new Date("2026-12-15T12:00:00Z"));
    await database.db.delete(aiUsage);
    queue.take();
    model.requests.length = 0;
  });

  afterAll(async () => {
    await database.close();
  });

  /** Records earlier AI spending for a user, dated now. */
  async function spend(userId: string, costUsd: number) {
    await database.db.insert(aiUsage).values({
      id: randomUUID(),
      userId,
      task: "summarize",
      model: "anthropic:claude-haiku-5-5",
      inputTokens: 0,
      outputTokens: 0,
      costUsd,
      outcome: "ok",
      createdAt: clock.now(),
    });
  }

  async function capture(userId: string) {
    const result = await captureText(library, userId, {
      text: "Sleep in a dark, cool room.",
      idempotencyKey: randomUUID(),
    });
    if (!result.ok || !result.discoveryId) throw new Error("capture failed");
    const processing = await getProcessing(deps, userId, result.discoveryId);
    const steps = Object.fromEntries(
      (processing?.steps ?? []).map((step) => [step.kind, step.id])
    ) as Record<StepKind, string>;
    return { discoveryId: result.discoveryId, steps };
  }

  async function summaryStep(userId: string, discoveryId: string) {
    const step = (await getProcessing(deps, userId, discoveryId))?.steps.find(
      (s) => s.kind === "summary"
    );
    return step && { status: step.status, reason: step.reason };
  }

  it("skips steps with quota_reached once the user's budget is used, and nothing else stops", async () => {
    const userId = await createTestUser(database.db);
    await spend(userId, BUDGET);
    const { discoveryId, steps } = await capture(userId);

    await runStep(deps, steps.summary);

    expect(model.requests).toEqual([]);
    expect(await summaryStep(userId, discoveryId)).toEqual({
      status: "skipped",
      reason: "quota_reached",
    });
    // Capture worked, and manual features keep working.
    expect((await addNote(deps, userId, discoveryId, "Still mine")).ok).toBe(true);
    expect((await getDiscovery(deps, userId, discoveryId))?.text).toBe(
      "Sleep in a dark, cool room."
    );
  });

  it("refuses a call whose worst case would go over the budget, even if it might fit", async () => {
    const userId = await createTestUser(database.db);
    // The Summary's worst case is its 400 output tokens ($0.0002) plus the prompt.
    await spend(userId, BUDGET - 0.0001);
    const { discoveryId, steps } = await capture(userId);
    await runStep(deps, steps.summary);
    expect(model.requests).toEqual([]);
    expect((await summaryStep(userId, discoveryId))?.reason).toBe("quota_reached");
  });

  it("counts only this calendar month in UTC, and the budget resets on the 1st", async () => {
    const userId = await createTestUser(database.db);
    clock.set(new Date("2026-11-30T23:59:00Z"));
    await spend(userId, BUDGET);
    clock.set(new Date("2026-12-01T00:00:00Z"));

    expect(await getQuotaStatus(deps, userId)).toEqual({
      usedUsd: 0,
      budgetUsd: BUDGET,
      share: 0,
      resetsOn: new Date("2027-01-01T00:00:00Z"),
    });
    const { discoveryId, steps } = await capture(userId);
    model.script("summarize", { output: { summary: SUMMARY } });
    await runStep(deps, steps.summary);
    expect((await summaryStep(userId, discoveryId))?.status).toBe("completed");
  });

  it("lets a skipped step run again after the reset, when the user retries it", async () => {
    const userId = await createTestUser(database.db);
    await spend(userId, BUDGET);
    const { discoveryId, steps } = await capture(userId);
    await runStep(deps, steps.summary);
    expect((await summaryStep(userId, discoveryId))?.reason).toBe("quota_reached");

    clock.set(new Date("2027-01-01T00:00:00Z"));
    await retryStep(deps, userId, discoveryId, "summary");
    model.script("summarize", { output: { summary: SUMMARY } });
    await runStep(deps, steps.summary);
    expect((await summaryStep(userId, discoveryId))?.status).toBe("completed");
  });

  it("reports the share used and the reset date", async () => {
    const userId = await createTestUser(database.db);
    await spend(userId, 0.25);
    await spend(userId, 0.09);
    const status = await getQuotaStatus(deps, userId);
    expect(status.usedUsd).toBeCloseTo(0.34, 8);
    expect(status.share).toBeCloseTo(0.34, 8);
    expect(status.resetsOn).toEqual(new Date("2027-01-01T00:00:00Z"));

    await spend(userId, 5);
    expect((await getQuotaStatus(deps, userId)).share).toBe(1);
  });

  it("keeps steps pending when the global cap is reached, alerts the operator, and runs them after the reset", async () => {
    const userId = await createTestUser(database.db);
    const others = await createTestUser(database.db);
    await spend(others, CAP);
    const { discoveryId, steps } = await capture(userId);
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);

    await runStep(deps, steps.summary);

    const alerts = stderr.mock.calls.map(([line]) => String(line));
    stderr.mockRestore();
    expect(alerts.some((line) => line.includes('"event":"ai.global_cap_reached"'))).toBe(true);
    expect(model.requests).toEqual([]);
    expect(await summaryStep(userId, discoveryId)).toEqual({
      status: "pending",
      reason: "global_cap_reached",
    });

    // The sweep leaves it alone for the rest of the month…
    clock.set(new Date("2026-12-31T23:59:00Z"));
    await sweep(deps);
    expect(queue.take().map((job) => job.stepId)).not.toContain(steps.summary);

    // …then queues it once the month has reset, and it runs.
    clock.set(new Date("2027-01-01T00:02:00Z"));
    await sweep(deps);
    expect(queue.take().map((job) => job.stepId)).toContain(steps.summary);
    model.script("summarize", { output: { summary: SUMMARY } });
    await runStep(deps, steps.summary);
    expect(await summaryStep(userId, discoveryId)).toEqual({ status: "completed", reason: null });
  });

  it("reads the limits from configuration, with defaults", () => {
    expect(parseAiLimits({})).toEqual({ userMonthlyBudgetUsd: 1, globalMonthlyCapUsd: 8 });
    expect(parseAiLimits({ userMonthlyBudgetUsd: "0.5", globalMonthlyCapUsd: "20" })).toEqual({
      userMonthlyBudgetUsd: 0.5,
      globalMonthlyCapUsd: 20,
    });
    expect(() => parseAiLimits({ userMonthlyBudgetUsd: "-1" })).toThrow();
    expect(() => parseAiLimits({ globalMonthlyCapUsd: "ten" })).toThrow();
  });
});
