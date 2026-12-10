import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { updateSettings } from "../account";
import { captureText, getDiscovery, type LibraryDependencies } from "../library";
import {
  createSteps,
  evaluateAgain,
  getProcessing,
  runEvaluation,
  runStep,
  type ProcessingDependencies,
  type StepKind,
} from "../processing";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createFakeModel, type FakeModel } from "../testing/fake-model";
import { createFakeFetcher } from "../testing/fake-fetcher";
import { createFakeQueue, type FakeQueue } from "../testing/fake-queue";
import { candidate, createFakeSearch, type FakeSearch } from "../testing/fake-search";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import { createTestUser } from "../testing/users";
import { getEvaluationHistory, latestVerdicts } from "./index";

const EXPLANATION =
  "Two controlled trials in adults found that magnesium shortened the time it took to fall asleep, though both were small.";

describe("evaluate again and history", () => {
  let database: TestDatabase;
  let clock: FakeClock;
  let model: FakeModel;
  let search: FakeSearch;
  let queue: FakeQueue;
  let deps: ProcessingDependencies;
  let library: LibraryDependencies;

  beforeAll(async () => {
    database = await createTestDatabase();
    clock = createFakeClock(new Date("2026-12-09T09:00:00Z"));
    model = createFakeModel();
    search = createFakeSearch();
    queue = createFakeQueue();
    deps = {
      db: database.db,
      clock,
      provider: model,
      models: { model: "anthropic:claude-haiku-5-5" },
      limits: { userMonthlyBudgetUsd: 1, globalMonthlyCapUsd: 8 },
      queue,
      search,
      fetcher: createFakeFetcher(),
    };
    library = {
      db: database.db,
      clock,
      onDiscoveryCreated: (tx, created) => createSteps(tx, created, clock.now()),
    };
  });

  beforeEach(() => {
    queue.take();
  });

  afterAll(async () => {
    await database.close();
  });

  /** A Discovery with one Claim; returns its ids and the first Evaluation's id. */
  async function claimFor(userId: string) {
    const captured = await captureText(library, userId, {
      text: "Magnesium shortens sleep latency in adults.",
      idempotencyKey: randomUUID(),
    });
    if (!captured.ok || !captured.discoveryId) throw new Error("capture failed");
    const discoveryId = captured.discoveryId;
    const steps = Object.fromEntries(
      ((await getProcessing(deps, userId, discoveryId))?.steps ?? []).map((s) => [s.kind, s.id])
    ) as Record<StepKind, string>;
    model.script("extract_claims", {
      output: {
        language: "en",
        claims: [
          {
            text: "Magnesium shortens sleep latency in adults",
            risk: "low",
            risk_uncertain: false,
          },
        ],
      },
    });
    await runStep(deps, steps.claims);
    const [job] = queue.take().filter((j) => j.kind === "evaluation");
    const claimId = (await getDiscovery(deps, userId, discoveryId))?.claims[0]?.id ?? "";
    return { discoveryId, claimId, evaluationId: job?.stepId ?? "" };
  }

  /** Completes an Evaluation with the given Verdict. */
  async function complete(evaluationId: string, verdict: string) {
    model.script("write_queries", { output: { queries: ["magnesium sleep latency"] } });
    search.script({ candidates: [candidate(1), candidate(2)] });
    model.script("assess_claim", {
      output: {
        verdict,
        explanation: EXPLANATION,
        relied_on: ["c1"],
        supporting: [],
        contradicting: [],
      },
    });
    await runEvaluation(deps, evaluationId);
  }

  /** Asks to evaluate again and returns the queued Evaluation id. */
  async function again(userId: string, claimId: string) {
    clock.advance(24 * 60 * 60_000);
    expect(await evaluateAgain(deps, userId, claimId)).toEqual({ ok: true });
    const [job] = queue.take();
    expect(job?.kind).toBe("evaluation");
    return job?.stepId ?? "";
  }

  it("appends a new Evaluation, shows it, and keeps the earlier one dated", async () => {
    const userId = await createTestUser(database.db);
    const { claimId, evaluationId } = await claimFor(userId);
    await complete(evaluationId, "some_support");
    const firstDone = clock.now();

    const second = await again(userId, claimId);
    expect(second).not.toBe(evaluationId);
    // While it runs, the earlier Verdict stays shown.
    let history = await getEvaluationHistory(deps, userId, claimId);
    expect(history.shown?.verdict).toBe("some_support");
    expect(history.current).toMatchObject({ id: second, status: "pending" });

    await complete(second, "well_supported");
    history = await getEvaluationHistory(deps, userId, claimId);
    expect(history.shown).toMatchObject({ id: second, verdict: "well_supported" });
    expect(history.current).toBeNull();
    expect(history.earlier.map((e) => [e.id, e.verdict, e.completedAt])).toEqual([
      [evaluationId, "some_support", firstDone],
    ]);
    expect(history.earlier[0]?.evidence.map((e) => e.title)).toEqual(["Study 1"]);
    expect((await latestVerdicts(deps, userId, [claimId])).get(claimId)?.verdict).toBe(
      "well_supported"
    );
  });

  it("keeps the previous Verdict shown when a re-evaluation fails", async () => {
    const userId = await createTestUser(database.db);
    const { claimId, evaluationId } = await claimFor(userId);
    await complete(evaluationId, "some_support");

    const second = await again(userId, claimId);
    model.script("write_queries", { output: { queries: ["magnesium sleep latency"] } });
    search.script({ candidates: [candidate(1)] });
    model.script("assess_claim", { failure: "refused" });
    await runEvaluation(deps, second);

    const history = await getEvaluationHistory(deps, userId, claimId);
    expect(history.shown).toMatchObject({ id: evaluationId, verdict: "some_support" });
    expect(history.current).toMatchObject({
      id: second,
      status: "failed",
      reason: "model_refused",
    });
    expect(history.earlier).toEqual([]);
    expect((await latestVerdicts(deps, userId, [claimId])).get(claimId)?.verdict).toBe(
      "some_support"
    );

    // A later attempt that completes moves the failed one into the history.
    const third = await again(userId, claimId);
    await complete(third, "not_supported");
    const after = await getEvaluationHistory(deps, userId, claimId);
    expect(after.shown?.id).toBe(third);
    expect(after.earlier.map((e) => [e.id, e.status])).toEqual([
      [second, "failed"],
      [evaluationId, "completed"],
    ]);
  });

  it("refuses while an Evaluation is waiting or running, and when AI is off", async () => {
    const userId = await createTestUser(database.db);
    const { claimId } = await claimFor(userId);
    // The first Evaluation is still pending.
    expect(await evaluateAgain(deps, userId, claimId)).toEqual({
      ok: false,
      reason: "in_progress",
    });
    expect(queue.sent).toEqual([]);

    const other = await claimFor(userId);
    await complete(other.evaluationId, "some_support");
    await updateSettings(database.db, userId, { aiEnabled: false, preferredLanguage: "en" });
    expect(await evaluateAgain(deps, userId, other.claimId)).toEqual({
      ok: false,
      reason: "ai_off",
    });
    expect((await getEvaluationHistory(deps, userId, other.claimId)).earlier).toEqual([]);
  });

  it("uses quota: a re-evaluation over budget is skipped and the previous Verdict stays", async () => {
    const userId = await createTestUser(database.db);
    const { claimId, evaluationId } = await claimFor(userId);
    await complete(evaluationId, "some_support");
    const second = await again(userId, claimId);

    const broke = { ...deps, limits: { userMonthlyBudgetUsd: 0.000001, globalMonthlyCapUsd: 8 } };
    await runEvaluation(broke, second);

    const history = await getEvaluationHistory(deps, userId, claimId);
    expect(history.current).toMatchObject({ status: "skipped", reason: "quota_reached" });
    expect(history.shown?.verdict).toBe("some_support");
  });

  it("keeps each user's Evaluations to themselves", async () => {
    const alice = await createTestUser(database.db);
    const bob = await createTestUser(database.db);
    const { claimId, evaluationId } = await claimFor(alice);
    await complete(evaluationId, "some_support");

    expect(await evaluateAgain(deps, bob, claimId)).toEqual({ ok: false, reason: "not_found" });
    expect(await getEvaluationHistory(deps, bob, claimId)).toEqual({
      shown: null,
      current: null,
      earlier: [],
    });
    expect((await latestVerdicts(deps, bob, [claimId])).size).toBe(0);
    expect((await getEvaluationHistory(deps, alice, claimId)).earlier).toEqual([]);
  });
});
