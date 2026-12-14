import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { updateSettings } from "../account";
import type { GatewayDependencies } from "../ai";
import { aiUsage, evaluations } from "../db/schema";
import { captureText, deleteDiscovery, saveClaims, type LibraryDependencies } from "../library";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createFakeModel, type FakeModel } from "../testing/fake-model";
import { createFakeQueue, type FakeQueue } from "../testing/fake-queue";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import { createTestUser } from "../testing/users";
import {
  answerSources,
  askQuestion,
  deleteAllQuestions,
  deleteQuestion,
  getQuestion,
  listQuestions,
  NOTHING_FOUND,
  retryQuestion,
  runQuestion,
  sweepQuestions,
} from "./index";

const answer = (overrides: Record<string, unknown> = {}) => ({
  covered: true,
  answer: "Your Discovery says magnesium may help sleep [d1].",
  cited: ["d1"],
  ...overrides,
});

describe("retrieval: Ask My Library", () => {
  let database: TestDatabase;
  let clock: FakeClock;
  let model: FakeModel;
  let queue: FakeQueue;
  let gateway: GatewayDependencies & { embedQuery: null };
  let library: LibraryDependencies;

  beforeAll(async () => {
    database = await createTestDatabase();
    clock = createFakeClock(new Date("2026-12-14T09:00:00Z"));
    model = createFakeModel();
    queue = createFakeQueue();
    gateway = {
      db: database.db,
      clock,
      provider: model,
      models: { model: "anthropic:claude-haiku-5-5" },
      limits: { userMonthlyBudgetUsd: 1, globalMonthlyCapUsd: 8 },
      // Words only: these tests find Discoveries by the question's words.
      embedQuery: null,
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

  async function discovery(
    userId: string,
    text: string,
    claims: Array<{ text: string; riskLevel: "low" | "elevated" | "high" }> = []
  ) {
    clock.advance(1_000);
    const captured = await captureText(library, userId, { text, idempotencyKey: randomUUID() });
    if (!captured.ok || !captured.discoveryId) throw new Error("capture failed");
    const claimIds = claims.length
      ? ((await saveClaims(library, userId, captured.discoveryId, { language: "en", claims })) ??
        [])
      : [];
    return { id: captured.discoveryId, claimIds };
  }

  /** Asks and runs the question, as the worker would. */
  async function ask(userId: string, question: string) {
    const asked = await askQuestion({ db: database.db, clock, queue }, userId, question);
    if (!asked.ok) throw new Error(asked.reason);
    expect(queue.take()).toEqual([{ stepId: asked.questionId, delaySeconds: 0, kind: "question" }]);
    const retry = await runQuestion(gateway, asked.questionId);
    return {
      id: asked.questionId,
      retry,
      stored: await getQuestion(database, userId, asked.questionId),
    };
  }

  it("answers without an AI call when nothing in the library matches", async () => {
    const userId = await createTestUser(database.db);
    await discovery(userId, "Taxes on sugary drinks reduced consumption in Mexico.");
    const { stored } = await ask(userId, "How do I sleep better?");
    expect(model.requests).toEqual([]);
    expect(stored).toMatchObject({
      status: "completed",
      answer: NOTHING_FOUND,
      citedIds: [],
      covered: false,
    });
  });

  it("sends the matching Discoveries with local ids, Risk levels and Verdicts, and numbers the citations", async () => {
    const userId = await createTestUser(database.db);
    const magnesium = await discovery(userId, "Magnesium in the evening may improve sleep.", [
      { text: "Magnesium improves sleep quality", riskLevel: "elevated" },
      { text: "Stop your sleep medication", riskLevel: "high" },
    ]);
    await database.db.insert(evaluations).values({
      id: randomUUID(),
      userId,
      claimId: magnesium.claimIds[0] ?? "",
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
    const darkness = await discovery(userId, "A dark bedroom helps sleep.");
    model.script("ask_library", {
      output: answer({
        answer: "Darkness helps [d2], and magnesium is marked Some support [d1].",
        cited: ["d2", "d1"],
      }),
    });

    const { stored } = await ask(userId, "What helps with sleep?");
    const prompt = model.requests[0]?.prompt ?? "";
    expect(prompt).toContain(
      "Claim: Magnesium improves sleep quality (risk: elevated; research: Some support)"
    );
    expect(prompt).toContain(
      "Claim: Stop your sleep medication (risk: HIGH; research: not assessed)"
    );
    expect(prompt).not.toContain(magnesium.id);
    // The order sent follows the ranking; the stored ids follow the citations.
    const sentOrder = [...prompt.matchAll(/\[(d\d)\] (.+)/g)].map(([, local, text]) => [
      local,
      text,
    ]);
    const localOf = (text: string) => sentOrder.find(([, line]) => line?.startsWith(text))?.[0];
    const idOf = {
      [localOf("Magnesium") ?? ""]: magnesium.id,
      [localOf("A dark") ?? ""]: darkness.id,
    };
    expect(stored).toMatchObject({
      status: "completed",
      covered: true,
      answer: "Darkness helps [1], and magnesium is marked Some support [2].",
      citedIds: [idOf["d2"], idOf["d1"]],
    });
  });

  it.each([
    ["a cited id not sent", answer({ cited: ["d1", "d9"] })],
    ["a marker not cited", answer({ answer: "It helps [d1] and [d2].", cited: ["d1"] })],
    ["covered without a citation", answer({ answer: "It helps.", cited: [] })],
    ["an invented dose", answer({ answer: "Take 400 mg of magnesium [d1]." })],
    ["an answer too long", answer({ answer: `${"x".repeat(1500)} [d1]` })],
  ])("refuses an Answer with %s, without retrying", async (_name, bad) => {
    const userId = await createTestUser(database.db);
    await discovery(userId, "Magnesium in the evening may improve sleep.");
    await discovery(userId, "A dark bedroom helps sleep.");
    model.script("ask_library", { output: bad });
    const { stored, retry } = await ask(userId, "What helps sleep?");
    expect(stored).toMatchObject({ status: "failed", reason: "invalid_output", answer: null });
    expect(retry).toBeNull();
  });

  it("accepts a dose that the Discovery itself gives, and an honest 'not covered'", async () => {
    const userId = await createTestUser(database.db);
    await discovery(userId, "A study gave 400 mg of magnesium before sleep.");
    model.script(
      "ask_library",
      { output: answer({ answer: "The study gave 400 mg [d1]." }) },
      {
        output: {
          covered: false,
          answer: "Your library doesn't say how long to sleep.",
          cited: [],
        },
      }
    );
    expect((await ask(userId, "magnesium sleep")).stored).toMatchObject({ status: "completed" });
    expect((await ask(userId, "how long should I sleep")).stored).toMatchObject({
      status: "completed",
      covered: false,
      citedIds: [],
    });
  });

  it("skips with ai_off, and with quota_reached once the budget is used", async () => {
    const off = await createTestUser(database.db);
    await updateSettings(database.db, off, { aiEnabled: false, preferredLanguage: "en" });
    await discovery(off, "Magnesium may improve sleep.");
    expect((await ask(off, "sleep")).stored).toMatchObject({ status: "skipped", reason: "ai_off" });

    const spent = await createTestUser(database.db);
    await discovery(spent, "Magnesium may improve sleep.");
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
    expect((await ask(spent, "sleep")).stored).toMatchObject({
      status: "skipped",
      reason: "quota_reached",
    });
    expect(model.requests).toEqual([]);
  });

  it("retries a provider error, and lets the user try a failed question again", async () => {
    const userId = await createTestUser(database.db);
    await discovery(userId, "Magnesium may improve sleep.");
    model.script("ask_library", { failure: "transient" });
    const first = await ask(userId, "sleep");
    expect(first.retry).toEqual({ retryInSeconds: 30 });
    expect(first.stored).toMatchObject({ status: "pending", reason: null });

    model.script("ask_library", { failure: "invalid_output" });
    const failed = await ask(userId, "magnesium");
    expect(failed.stored?.status).toBe("failed");
    expect(await retryQuestion({ db: database.db, clock, queue }, userId, failed.id)).toBe(true);
    expect(queue.take()).toEqual([{ stepId: failed.id, delaySeconds: 0, kind: "question" }]);
    model.script("ask_library", { output: answer() });
    await runQuestion(gateway, failed.id);
    expect((await getQuestion(database, userId, failed.id))?.status).toBe("completed");
    expect(await sweepQuestions(gateway)).toEqual([]);
  });

  it("checks the question, and keeps the 20 latest", async () => {
    const userId = await createTestUser(database.db);
    const deps = { db: database.db, clock, queue };
    expect(await askQuestion(deps, userId, "   ")).toEqual({ ok: false, reason: "question_empty" });
    expect(await askQuestion(deps, userId, "é".repeat(501))).toEqual({
      ok: false,
      reason: "question_too_long",
    });
    expect((await askQuestion(deps, userId, "é".repeat(500))).ok).toBe(true);
    for (let i = 0; i < 20; i++) {
      clock.advance(1_000);
      await askQuestion(deps, userId, `Question ${String(i)}`);
    }
    const kept = await listQuestions(database, userId);
    expect(kept).toHaveLength(20);
    expect(kept[0]?.question).toBe("Question 19");
    expect(kept.map((question) => question.question)).not.toContain("é".repeat(500));
  });

  it("deletes one question or all of them, and marks a cited Discovery deleted since", async () => {
    const userId = await createTestUser(database.db);
    const source = await discovery(userId, "Magnesium may improve sleep.");
    model.script("ask_library", { output: answer() });
    const first = await ask(userId, "sleep");
    expect(await answerSources(database, userId, first.stored?.citedIds ?? [])).toEqual([
      expect.objectContaining({ id: source.id, text: "Magnesium may improve sleep." }),
    ]);
    await deleteDiscovery(library, userId, source.id);
    expect(await answerSources(database, userId, first.stored?.citedIds ?? [])).toEqual([
      { id: source.id, deleted: true },
    ]);

    await askQuestion({ db: database.db, clock, queue }, userId, "another");
    expect(await deleteQuestion(database, userId, first.id)).toBe(true);
    expect(await deleteQuestion(database, userId, first.id)).toBe(false);
    expect(await deleteAllQuestions(database, userId)).toBe(1);
    expect(await listQuestions(database, userId)).toEqual([]);
  });

  it("never sends, shows or deletes another user's Discoveries and questions", async () => {
    const owner = await createTestUser(database.db);
    const other = await createTestUser(database.db);
    const mine = await discovery(owner, "Magnesium may improve sleep.");
    model.script("ask_library", { output: answer() });
    const asked = await ask(owner, "sleep");

    // The other user's question finds none of the owner's Discoveries.
    expect((await ask(other, "sleep")).stored).toMatchObject({ answer: NOTHING_FOUND });
    expect(await getQuestion(database, other, asked.id)).toBeNull();
    expect(await deleteQuestion(database, other, asked.id)).toBe(false);
    expect(await retryQuestion({ db: database.db, clock, queue }, other, asked.id)).toBe(false);
    expect(await answerSources(database, other, [mine.id])).toEqual([
      { id: mine.id, deleted: true },
    ]);
    expect(await listQuestions(database, owner)).toHaveLength(1);
  });
});
