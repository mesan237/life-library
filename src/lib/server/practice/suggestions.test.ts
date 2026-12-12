import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { updateSettings } from "../account";
import { hasDose, type GatewayDependencies } from "../ai";
import { aiUsage, evaluations } from "../db/schema";
import { captureText, saveClaims, type LibraryDependencies } from "../library";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createFakeModel, type FakeModel } from "../testing/fake-model";
import { createFakeQueue, type FakeQueue } from "../testing/fake-queue";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import { createTestUser } from "../testing/users";
import {
  createPractice,
  getPractice,
  requestSuggestions,
  runSuggestions,
  suggestionOf,
  suggestionsOf,
  sweepSuggestions,
  type PracticeDependencies,
} from "./index";

type Risk = "low" | "elevated" | "high";

const suggestion = (overrides: Record<string, unknown> = {}) => ({
  title: "Walk for ten minutes after lunch",
  kind: "habit",
  schedule: "weekdays",
  why: "To feel more awake in the afternoon.",
  claim_ids: ["k1"],
  ...overrides,
});

describe("practice: Practice suggestions", () => {
  let database: TestDatabase;
  let clock: FakeClock;
  let model: FakeModel;
  let queue: FakeQueue;
  let deps: PracticeDependencies & { queue: FakeQueue };
  let gateway: GatewayDependencies;
  let library: LibraryDependencies;

  beforeAll(async () => {
    database = await createTestDatabase();
    clock = createFakeClock(new Date("2026-12-12T09:00:00Z"));
    model = createFakeModel();
    queue = createFakeQueue();
    deps = { db: database.db, clock, queue };
    gateway = {
      db: database.db,
      clock,
      provider: model,
      models: { model: "anthropic:claude-haiku-5-5" },
      limits: { userMonthlyBudgetUsd: 1, globalMonthlyCapUsd: 8 },
    };
    library = { db: database.db, clock };
  });

  beforeEach(async () => {
    clock.advance(60_000);
    queue.take();
    model.requests.length = 0;
    await database.db.delete(aiUsage);
  });

  afterAll(async () => {
    await database.close();
  });

  async function discoveryWith(userId: string, risks: Risk[]) {
    const captured = await captureText(library, userId, {
      text: "Short walks after meals help with energy.",
      idempotencyKey: randomUUID(),
    });
    if (!captured.ok || !captured.discoveryId) throw new Error("capture failed");
    const claimIds =
      (await saveClaims(library, userId, captured.discoveryId, {
        language: "en",
        claims: risks.map((riskLevel, index) => ({
          text: `Claim number ${String(index)}`,
          riskLevel,
        })),
      })) ?? [];
    return { discoveryId: captured.discoveryId, claimIds };
  }

  /** Asks for suggestions and runs the job, as the worker would. */
  async function ask(userId: string, discoveryId: string) {
    const requested = await requestSuggestions(deps, userId, discoveryId);
    if (!requested.ok) throw new Error(requested.reason);
    expect(queue.take()).toEqual([
      { stepId: requested.setId, delaySeconds: 0, kind: "suggestions" },
    ]);
    const retry = await runSuggestions(gateway, requested.setId);
    return { setId: requested.setId, retry, set: await suggestionsOf(deps, userId, discoveryId) };
  }

  it("stores up to three suggestions, with schedules as weekdays and the real Claim ids", async () => {
    const userId = await createTestUser(database.db);
    const { discoveryId, claimIds } = await discoveryWith(userId, ["low", "elevated"]);
    model.script("suggest_practices", {
      output: {
        suggestions: [
          suggestion(),
          suggestion({ title: "Stand up every hour", schedule: "every_day", claim_ids: ["k2"] }),
          suggestion({ title: "Buy walking shoes", kind: "action", schedule: null }),
        ],
      },
    });

    const { set } = await ask(userId, discoveryId);
    expect(set).toEqual({
      status: "completed",
      reason: null,
      suggestions: [
        {
          title: "Walk for ten minutes after lunch",
          kind: "habit",
          weekdays: [1, 2, 3, 4, 5],
          why: "To feel more awake in the afternoon.",
          claimIds: [claimIds[0]],
        },
        expect.objectContaining({ weekdays: [1, 2, 3, 4, 5, 6, 7], claimIds: [claimIds[1]] }),
        expect.objectContaining({ kind: "action", weekdays: null }),
      ],
    });
    // The prompt carries local ids and the Verdict, never stored ids.
    const prompt = model.requests[0]?.prompt ?? "";
    expect(prompt).toContain("[k1] Claim number 0 (risk: low; research: not assessed)");
    expect(prompt).not.toContain(claimIds[0] ?? "none");
  });

  it("never sends High-risk Claims, and refuses output that points at one", async () => {
    const userId = await createTestUser(database.db);
    const { discoveryId, claimIds } = await discoveryWith(userId, ["high", "low"]);
    await database.db.insert(evaluations).values({
      id: randomUUID(),
      userId,
      claimId: claimIds[1] ?? "",
      status: "completed",
      verdict: "some_support",
      explanation: "Explanation",
      queries: [],
      model: "anthropic:claude-haiku-5-5",
      nextAttemptAt: clock.now(),
      createdAt: clock.now(),
      updatedAt: clock.now(),
      completedAt: clock.now(),
    });
    model.script("suggest_practices", {
      output: { suggestions: [suggestion({ claim_ids: ["k2"] })] },
    });

    const { set } = await ask(userId, discoveryId);
    const prompt = model.requests[0]?.prompt ?? "";
    expect(prompt).not.toContain("Claim number 0");
    expect(prompt).toContain("[k1] Claim number 1 (risk: low; research: some support)");
    // k2 was never sent: the High Claim isn't reachable.
    expect(set).toMatchObject({ status: "failed", reason: "invalid_output" });
  });

  it("makes no call and stores no suggestions when only High-risk Claims exist", async () => {
    const userId = await createTestUser(database.db);
    const { discoveryId } = await discoveryWith(userId, ["high"]);
    const { set } = await ask(userId, discoveryId);
    expect(model.requests).toEqual([]);
    expect(set).toEqual({ status: "completed", reason: null, suggestions: [] });
  });

  it.each([
    ["a schedule on an Action", suggestion({ kind: "action", schedule: "every_day" })],
    ["no schedule on a Habit", suggestion({ schedule: null })],
    ["a dose in the title", suggestion({ title: "Take 400 mg of magnesium" })],
    ["a fasting length in the why", suggestion({ why: "Start with 16 hours of fasting." })],
    ["a French dose", suggestion({ title: "Prendre 2,5 g de créatine" })],
    ["no Claim", suggestion({ claim_ids: [] })],
    ["a title too long", suggestion({ title: "x".repeat(121) })],
  ])("refuses output with %s, without retrying", async (_name, bad) => {
    const userId = await createTestUser(database.db);
    const { discoveryId } = await discoveryWith(userId, ["low"]);
    model.script("suggest_practices", { output: { suggestions: [bad] } });
    const { set, retry } = await ask(userId, discoveryId);
    expect(set).toMatchObject({ status: "failed", reason: "invalid_output", suggestions: [] });
    expect(retry).toBeNull();
  });

  it("refuses more than three suggestions", async () => {
    const userId = await createTestUser(database.db);
    const { discoveryId } = await discoveryWith(userId, ["low"]);
    model.script("suggest_practices", {
      output: { suggestions: [suggestion(), suggestion(), suggestion(), suggestion()] },
    });
    expect((await ask(userId, discoveryId)).set).toMatchObject({ reason: "invalid_output" });
  });

  it("spots doses and fasting lengths, and lets ordinary numbers through", () => {
    expect(hasDose("Take 1000 IU of vitamin D")).toBe(true);
    expect(hasDose("16 h de jeûne")).toBe(true);
    expect(hasDose("Walk for 10 minutes")).toBe(false);
    expect(hasDose("Read 5 pages before bed")).toBe(false);
  });

  it("skips with ai_off when AI is turned off, and with quota_reached when the budget is used", async () => {
    const off = await createTestUser(database.db);
    await updateSettings(database.db, off, { aiEnabled: false, preferredLanguage: "en" });
    const first = await discoveryWith(off, ["low"]);
    expect((await ask(off, first.discoveryId)).set).toMatchObject({
      status: "skipped",
      reason: "ai_off",
    });

    const spent = await createTestUser(database.db);
    const second = await discoveryWith(spent, ["low"]);
    await database.db.insert(aiUsage).values({
      id: randomUUID(),
      userId: spent,
      task: "summarize",
      model: "anthropic:claude-haiku-5-5",
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 1,
      outcome: "ok",
      createdAt: clock.now(),
    });
    expect((await ask(spent, second.discoveryId)).set).toMatchObject({
      status: "skipped",
      reason: "quota_reached",
    });
    expect(model.requests).toEqual([]);
  });

  it("retries a provider error, and replaces the set when asked again", async () => {
    const userId = await createTestUser(database.db);
    const { discoveryId } = await discoveryWith(userId, ["low"]);
    model.script("suggest_practices", { failure: "transient" });
    const first = await ask(userId, discoveryId);
    expect(first.retry).toEqual({ retryInSeconds: 30 });
    expect(first.set).toMatchObject({ status: "pending", reason: null });

    // Asking again replaces it: the old job finds nothing to run.
    model.script("suggest_practices", { output: { suggestions: [suggestion()] } });
    const second = await ask(userId, discoveryId);
    expect(second.setId).toBe(first.setId);
    expect(second.set?.suggestions).toHaveLength(1);
    clock.advance(60_000);
    expect(await runSuggestions(gateway, first.setId)).toBeNull();
    expect(await sweepSuggestions(deps)).toEqual([]);
  });

  it("pre-fills the Practice form from a suggestion, and saving queues the risk check", async () => {
    const userId = await createTestUser(database.db);
    const { discoveryId } = await discoveryWith(userId, ["low"]);
    model.script("suggest_practices", { output: { suggestions: [suggestion()] } });
    await ask(userId, discoveryId);

    const picked = await suggestionOf(deps, userId, discoveryId, 0);
    expect(picked).toMatchObject({ title: "Walk for ten minutes after lunch", kind: "habit" });
    expect(await suggestionOf(deps, userId, discoveryId, 1)).toBeNull();
    const created = await createPractice(deps, userId, {
      kind: picked?.kind ?? "habit",
      title: picked?.title ?? "",
      why: picked?.why,
      weekdays: picked?.weekdays ?? [],
      discoveryId,
    });
    if (!created.ok) throw new Error(created.reason);
    expect(await getPractice(deps, userId, created.practiceId)).toMatchObject({
      state: "queued",
      discoveryId,
      weekdays: [1, 2, 3, 4, 5],
      riskCheck: { status: "pending" },
    });
    expect(queue.take()).toEqual([
      { stepId: created.practiceId, delaySeconds: 0, kind: "risk_check" },
    ]);
  });

  it("never lets another user ask for, or read, suggestions on a Discovery", async () => {
    const owner = await createTestUser(database.db);
    const other = await createTestUser(database.db);
    const { discoveryId } = await discoveryWith(owner, ["low"]);
    model.script("suggest_practices", { output: { suggestions: [suggestion()] } });
    await ask(owner, discoveryId);
    expect(await requestSuggestions(deps, other, discoveryId)).toEqual({
      ok: false,
      reason: "discovery_not_found",
    });
    expect(await suggestionsOf(deps, other, discoveryId)).toBeNull();
    expect(await suggestionOf(deps, other, discoveryId, 0)).toBeNull();
    expect((await suggestionsOf(deps, owner, discoveryId))?.suggestions).toHaveLength(1);
  });
});
