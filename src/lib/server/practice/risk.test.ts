import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { updateSettings } from "../account";
import type { GatewayDependencies, ModelProvider } from "../ai";
import { aiUsage, evaluations, practices } from "../db/schema";
import { captureText, saveClaims, type LibraryDependencies } from "../library";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createFakeModel, type FakeModel } from "../testing/fake-model";
import { createFakeQueue, type FakeQueue } from "../testing/fake-queue";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import { createTestUser } from "../testing/users";
import {
  createPractice,
  editPractice,
  getPractice,
  retryRiskCheck,
  risksOf,
  runRiskCheck,
  sweepRiskChecks,
  type PracticeDependencies,
} from "./index";

const MINUTE = 60_000;

describe("practice: risk check and evidence warning", () => {
  let database: TestDatabase;
  let clock: FakeClock;
  let model: FakeModel;
  let queue: FakeQueue;
  let deps: PracticeDependencies;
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
    clock.advance(MINUTE);
    queue.take();
    model.requests.length = 0;
    await database.db.delete(aiUsage);
  });

  afterAll(async () => {
    await database.close();
  });

  const assessed = (risk_level: string, risk_uncertain = false) => ({
    output: { risk_level, risk_uncertain },
  });

  async function practiceOf(
    userId: string,
    input: { title?: string; why?: string; discoveryId?: string } = {}
  ) {
    const result = await createPractice(deps, userId, {
      kind: "habit",
      title: input.title ?? "Walk after lunch",
      why: input.why,
      weekdays: [1, 2, 3, 4, 5],
      discoveryId: input.discoveryId,
    });
    if (!result.ok) throw new Error(result.reason);
    return result.practiceId;
  }

  async function discoveryWith(userId: string, risks: Array<"low" | "elevated" | "high">) {
    const captured = await captureText(library, userId, {
      text: "Magnesium helps sleep.",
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

  async function addVerdict(
    userId: string,
    claimId: string,
    verdict: "not_supported" | "some_support"
  ) {
    clock.advance(MINUTE);
    await database.db.insert(evaluations).values({
      id: randomUUID(),
      userId,
      claimId,
      status: "completed",
      verdict,
      explanation: "Explanation",
      queries: [],
      model: "anthropic:claude-haiku-5-5",
      nextAttemptAt: clock.now(),
      createdAt: clock.now(),
      updatedAt: clock.now(),
      completedAt: clock.now(),
    });
  }

  async function riskOf(userId: string, practiceId: string) {
    const practice = await getPractice(deps, userId, practiceId);
    if (!practice) throw new Error("no practice");
    return (await risksOf(deps, userId, [practice])).get(practiceId);
  }

  it("queues the check on creation and treats Adoption as Elevated until it completes", async () => {
    const userId = await createTestUser(database.db);
    const practiceId = await practiceOf(userId, { why: "I feel sluggish" });
    expect(queue.take()).toEqual([{ stepId: practiceId, delaySeconds: 0, kind: "risk_check" }]);
    expect((await getPractice(deps, userId, practiceId))?.riskCheck).toEqual({
      status: "pending",
      reason: null,
    });
    expect(await riskOf(userId, practiceId)).toEqual({
      level: "low",
      checked: false,
      adoptionLevel: "elevated",
      notSupported: false,
    });

    model.script("assess_practice_risk", assessed("low"));
    expect(await runRiskCheck(gateway, practiceId)).toBeNull();
    expect((await getPractice(deps, userId, practiceId))?.riskCheck.status).toBe("completed");
    expect(await riskOf(userId, practiceId)).toEqual({
      level: "low",
      checked: true,
      adoptionLevel: "low",
      notSupported: false,
    });

    // The model saw the title and why inside their blocks, and nothing else of the user's.
    const [request] = model.requests;
    expect(request?.task).toBe("assess_practice_risk");
    expect(request?.prompt).toContain("<practice>\nWalk after lunch\n</practice>");
    expect(request?.prompt).toContain("<why>\nI feel sluggish\n</why>");
    // Running it again does nothing: the check is no longer pending.
    expect(await runRiskCheck(gateway, practiceId)).toBeNull();
    expect(model.requests).toHaveLength(1);
  });

  it("raises the level by one when the model is unsure", async () => {
    const userId = await createTestUser(database.db);
    const practiceId = await practiceOf(userId, { title: "Cold showers every morning" });
    model.script("assess_practice_risk", assessed("elevated", true));
    await runRiskCheck(gateway, practiceId);
    expect((await riskOf(userId, practiceId))?.level).toBe("high");
  });

  it("takes the highest of the Discovery's Claims and the wording check", async () => {
    const userId = await createTestUser(database.db);
    const risky = await discoveryWith(userId, ["low", "high"]);
    const fromHigh = await practiceOf(userId, { discoveryId: risky.discoveryId });
    model.script("assess_practice_risk", assessed("low"));
    await runRiskCheck(gateway, fromHigh);
    expect(await riskOf(userId, fromHigh)).toMatchObject({ level: "high", adoptionLevel: "high" });

    const mild = await discoveryWith(userId, ["low"]);
    const wordedRisky = await practiceOf(userId, {
      discoveryId: mild.discoveryId,
      title: "Take a magnesium supplement",
    });
    // Before the check completes, the Claims alone give Low, and Adoption counts it as Elevated.
    expect(await riskOf(userId, wordedRisky)).toMatchObject({
      level: "low",
      adoptionLevel: "elevated",
    });
    model.script("assess_practice_risk", assessed("elevated"));
    await runRiskCheck(gateway, wordedRisky);
    expect(await riskOf(userId, wordedRisky)).toMatchObject({
      level: "elevated",
      checked: true,
      adoptionLevel: "elevated",
    });
  });

  it("follows later re-extraction without changing the Practice's state (P48)", async () => {
    const userId = await createTestUser(database.db);
    const { discoveryId } = await discoveryWith(userId, ["low"]);
    const practiceId = await practiceOf(userId, { discoveryId });
    model.script("assess_practice_risk", assessed("low"));
    await runRiskCheck(gateway, practiceId);
    await database.db
      .update(practices)
      .set({ state: "experimenting" })
      .where(eq(practices.id, practiceId));

    await saveClaims(library, userId, discoveryId, {
      language: "en",
      claims: [{ text: "Stop your medication instead", riskLevel: "high" }],
    });
    expect((await riskOf(userId, practiceId))?.level).toBe("high");
    expect((await getPractice(deps, userId, practiceId))?.state).toBe("experimenting");
  });

  it("warns when a Claim's latest Verdict is Not supported, and only the latest counts", async () => {
    const userId = await createTestUser(database.db);
    const { discoveryId, claimIds } = await discoveryWith(userId, ["low", "low"]);
    const practiceId = await practiceOf(userId, { discoveryId });
    expect((await riskOf(userId, practiceId))?.notSupported).toBe(false);

    await addVerdict(userId, claimIds[1] ?? "", "not_supported");
    expect((await riskOf(userId, practiceId))?.notSupported).toBe(true);

    await addVerdict(userId, claimIds[1] ?? "", "some_support");
    expect((await riskOf(userId, practiceId))?.notSupported).toBe(false);
  });

  it("skips the check with AI off, keeps Adoption at Elevated, and can be retried", async () => {
    const userId = await createTestUser(database.db);
    await updateSettings(database.db, userId, { aiEnabled: false, preferredLanguage: "en" });
    const practiceId = await practiceOf(userId);
    queue.take();
    expect(await runRiskCheck(gateway, practiceId)).toBeNull();
    expect(model.requests).toEqual([]);
    expect((await getPractice(deps, userId, practiceId))?.riskCheck).toEqual({
      status: "skipped",
      reason: "ai_off",
    });
    expect((await riskOf(userId, practiceId))?.adoptionLevel).toBe("elevated");

    await updateSettings(database.db, userId, { aiEnabled: true, preferredLanguage: "en" });
    expect(await retryRiskCheck({ ...deps, queue }, userId, practiceId)).toEqual({ ok: true });
    expect(queue.take()).toEqual([{ stepId: practiceId, delaySeconds: 0, kind: "risk_check" }]);
    model.script("assess_practice_risk", assessed("low"));
    await runRiskCheck(gateway, practiceId);
    expect((await riskOf(userId, practiceId))?.adoptionLevel).toBe("low");
    expect(await retryRiskCheck({ ...deps, queue }, userId, practiceId)).toEqual({
      ok: false,
      reason: "not_retryable",
    });
  });

  it("retries transient errors, then fails; invalid output fails at once", async () => {
    const userId = await createTestUser(database.db);
    const practiceId = await practiceOf(userId);
    model.script(
      "assess_practice_risk",
      { failure: "transient" },
      { failure: "transient" },
      { failure: "transient" },
      { failure: "transient" }
    );
    for (const delay of [30, 120, 600]) {
      expect(await runRiskCheck(gateway, practiceId)).toEqual({ retryInSeconds: delay });
      expect((await getPractice(deps, userId, practiceId))?.riskCheck.status).toBe("pending");
      clock.advance(delay * 1000);
    }
    expect(await runRiskCheck(gateway, practiceId)).toBeNull();
    expect((await getPractice(deps, userId, practiceId))?.riskCheck).toEqual({
      status: "failed",
      reason: "provider_error",
    });

    const other = await practiceOf(userId, { title: "Stretch" });
    model.script("assess_practice_risk", { output: { risk_level: "extreme" } });
    expect(await runRiskCheck(gateway, other)).toBeNull();
    expect((await getPractice(deps, userId, other))?.riskCheck.status).toBe("failed");
  });

  it("lets newer wording supersede a check that is running", async () => {
    const userId = await createTestUser(database.db);
    const practiceId = await practiceOf(userId, { title: "Take vitamin D" });
    // While the model answers for the old title, the user renames the Practice.
    const editingProvider: ModelProvider = {
      async generate(request) {
        await editPractice(deps, userId, practiceId, {
          kind: "habit",
          title: "Stop my blood pressure medication",
          weekdays: [1],
        });
        return model.generate(request);
      },
    };
    model.script("assess_practice_risk", assessed("low"));
    queue.take();
    await runRiskCheck({ ...gateway, provider: editingProvider }, practiceId);

    // The old answer was not saved; the new wording waits for its own check.
    expect((await getPractice(deps, userId, practiceId))?.riskCheck.status).toBe("pending");
    expect(queue.take()).toEqual([{ stepId: practiceId, delaySeconds: 0, kind: "risk_check" }]);
    model.script("assess_practice_risk", assessed("high"));
    await runRiskCheck(gateway, practiceId);
    expect((await riskOf(userId, practiceId))?.level).toBe("high");
  });

  it("checks again when the title, why or kind changes, but not for a schedule change", async () => {
    const userId = await createTestUser(database.db);
    const practiceId = await practiceOf(userId);
    model.script("assess_practice_risk", assessed("low"));
    await runRiskCheck(gateway, practiceId);
    queue.take();

    const edit = (input: { title?: string; why?: string; kind?: string; weekdays?: number[] }) =>
      editPractice(deps, userId, practiceId, {
        kind: input.kind ?? "habit",
        title: input.title ?? "Walk after lunch",
        why: input.why,
        weekdays: input.weekdays ?? [1, 2, 3, 4, 5],
      });

    await edit({ weekdays: [6, 7] });
    expect(queue.take()).toEqual([]);
    expect((await riskOf(userId, practiceId))?.checked).toBe(true);

    await edit({ weekdays: [6, 7], why: "Doctor says to fast for three days" });
    expect(queue.take()).toHaveLength(1);
    expect((await riskOf(userId, practiceId))?.checked).toBe(false);
  });

  it("recovers checks whose job was lost", async () => {
    const userId = await createTestUser(database.db);
    const lost = await practiceOf(userId, { title: "Lost job" });
    const stuck = await practiceOf(userId, { title: "Stuck job" });
    await database.db
      .update(practices)
      .set({ riskCheckStatus: "running", riskCheckUpdatedAt: clock.now() })
      .where(eq(practices.id, stuck));
    clock.advance(16 * MINUTE);
    const swept = await sweepRiskChecks(deps);
    expect(swept).toEqual(expect.arrayContaining([lost, stuck]));
  });

  it("keeps every user to their own Practices", async () => {
    const userA = await createTestUser(database.db);
    const userB = await createTestUser(database.db);
    const { discoveryId } = await discoveryWith(userA, ["high"]);
    const practiceId = await practiceOf(userA, { discoveryId });
    await updateSettings(database.db, userA, { aiEnabled: false, preferredLanguage: "en" });
    await runRiskCheck(gateway, practiceId);

    expect(await retryRiskCheck({ ...deps, queue }, userB, practiceId)).toEqual({
      ok: false,
      reason: "not_found",
    });
    const practice = await getPractice(deps, userA, practiceId);
    if (!practice) throw new Error("no practice");
    // Asked as user B, user A's Claims are invisible.
    expect((await risksOf(deps, userB, [practice])).get(practiceId)?.level).toBe("low");
    expect((await risksOf(deps, userA, [practice])).get(practiceId)?.level).toBe("high");
  });
});
