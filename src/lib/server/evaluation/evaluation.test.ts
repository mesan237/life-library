import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { updateSettings } from "../account";
import { doses, looksEnglish } from "../ai";
import { captureText, deleteDiscovery, getDiscovery, type LibraryDependencies } from "../library";
import {
  createSteps,
  getProcessing,
  retryStep,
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
import { abstractFromInvertedIndex, createOpenAlexSearch, getLatestEvaluation } from "./index";

const EXPLANATION =
  "Two controlled trials in adults found that magnesium shortened the time it took to fall asleep, though both were small.";
const QUERIES = { queries: ["magnesium supplementation sleep latency"] };

function assessment(overrides: Record<string, unknown> = {}) {
  return {
    output: {
      verdict: "some_support",
      explanation: EXPLANATION,
      relied_on: ["c1", "c2"],
      supporting: [],
      contradicting: [],
      ...overrides,
    },
  };
}

describe("evaluation", () => {
  let database: TestDatabase;
  let clock: FakeClock;
  let model: FakeModel;
  let search: FakeSearch;
  let queue: FakeQueue;
  let deps: ProcessingDependencies;
  let library: LibraryDependencies;

  beforeAll(async () => {
    database = await createTestDatabase();
    clock = createFakeClock(new Date("2026-12-07T09:00:00Z"));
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
    model.requests.length = 0;
    search.calls.length = 0;
  });

  afterAll(async () => {
    await database.close();
  });

  /**
   * Captures a Discovery and completes its Claims step with the given Claims.
   * Returns the Discovery, its Claims and the queued Evaluation ids.
   */
  async function withClaims(
    userId: string,
    claims = ["Magnesium shortens sleep latency in adults"]
  ) {
    clock.advance(60_000);
    const captured = await captureText(library, userId, {
      text: claims.join(". "),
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
        claims: claims.map((text) => ({ text, risk: "low", risk_uncertain: false })),
      },
    });
    await runStep(deps, steps.claims);
    const evaluationIds = queue
      .take()
      .filter((job) => job.kind === "evaluation")
      .map((job) => job.stepId);
    const claimIds = (await getDiscovery(deps, userId, discoveryId))?.claims.map((c) => c.id) ?? [];
    model.requests.length = 0;
    return { discoveryId, claimIds, evaluationIds };
  }

  it("creates and queues one pending Evaluation per Claim with the Claims", async () => {
    const userId = await createTestUser(database.db);
    const { discoveryId, claimIds, evaluationIds } = await withClaims(userId, [
      "Magnesium shortens sleep latency in adults",
      "Walking after meals lowers blood sugar",
    ]);
    expect(claimIds).toHaveLength(2);
    expect(evaluationIds).toHaveLength(2);
    const line = (await getProcessing(deps, userId, discoveryId))?.steps.at(-1);
    expect(line).toMatchObject({ kind: "evaluations", status: "pending", reason: null });
  });

  it("writes queries, searches, assesses with local ids, and stores the Verdict and its Evidence", async () => {
    const userId = await createTestUser(database.db);
    const { claimIds, evaluationIds } = await withClaims(userId);
    const [claimId = "", evaluationId = ""] = [claimIds[0], evaluationIds[0]];
    model.script("write_queries", { output: QUERIES });
    search.script({ candidates: [candidate(1), candidate(2), candidate(3)] });
    model.script("assess_claim", assessment());

    expect(await runEvaluation(deps, evaluationId)).toBeNull();

    expect(search.calls).toEqual([QUERIES.queries]);
    const assessRequest = model.requests.find((r) => r.task === "assess_claim");
    expect(assessRequest?.prompt).toContain("[c1] Study 1");
    expect(assessRequest?.prompt).not.toContain("W1");
    expect(assessRequest?.prompt).toContain("Magnesium shortens sleep latency in adults");

    const evaluation = await getLatestEvaluation(deps, userId, claimId);
    expect(evaluation).toMatchObject({
      status: "completed",
      verdict: "some_support",
      explanation: EXPLANATION,
      reason: null,
      retrievedAt: clock.now(),
    });
    expect(evaluation?.evidence.map((e) => [e.title, e.url, e.stance])).toEqual([
      ["Study 1", "https://doi.org/10.1/1", null],
      ["Study 2", "https://doi.org/10.1/2", null],
    ]);
    expect(evaluation?.evidence[0]).toMatchObject({
      provider: "openalex",
      authors: ["Ada Lovelace", "Grace Hopper", "Alan Turing", "Katherine Johnson"],
      year: 2021,
      venue: "Journal of Tests",
      excerpt: "Abstract of study 1.",
    });
  });

  it("gives Insufficient evidence with no assessment call when nothing is found", async () => {
    const userId = await createTestUser(database.db);
    const { claimIds, evaluationIds } = await withClaims(userId);
    model.script("write_queries", { output: QUERIES });
    search.script({ candidates: [] });

    await runEvaluation(deps, evaluationIds[0] ?? "");

    expect(model.requests.map((r) => r.task)).toEqual(["write_queries"]);
    const evaluation = await getLatestEvaluation(deps, userId, claimIds[0] ?? "");
    expect(evaluation?.verdict).toBe("insufficient_evidence");
    expect(evaluation?.explanation).toContain("This does not mean the claim is false");
    expect(evaluation?.evidence).toEqual([]);
  });

  it("stores both sides of a Mixed Verdict", async () => {
    const userId = await createTestUser(database.db);
    const { claimIds, evaluationIds } = await withClaims(userId);
    model.script("write_queries", { output: QUERIES });
    search.script({ candidates: [candidate(1), candidate(2), candidate(3)] });
    model.script(
      "assess_claim",
      assessment({
        verdict: "mixed",
        relied_on: ["c1", "c2", "c3"],
        supporting: ["c1", "c3"],
        contradicting: ["c2"],
      })
    );
    await runEvaluation(deps, evaluationIds[0] ?? "");
    const evaluation = await getLatestEvaluation(deps, userId, claimIds[0] ?? "");
    expect(evaluation?.verdict).toBe("mixed");
    expect(evaluation?.evidence.map((e) => [e.title, e.stance])).toEqual([
      ["Study 1", "supports"],
      ["Study 2", "contradicts"],
      ["Study 3", "supports"],
    ]);
  });

  describe("fails with invalid_output, storing no Verdict or Evidence, when", () => {
    it.each([
      ["a cited id was never sent", assessment({ relied_on: ["c1", "c9"] })],
      [
        "Mixed has one side empty",
        assessment({ verdict: "mixed", supporting: ["c1", "c2"], contradicting: [] }),
      ],
      [
        "the sides overlap",
        assessment({ verdict: "mixed", supporting: ["c1", "c2"], contradicting: ["c2"] }),
      ],
      [
        "a side cites a document not relied on",
        assessment({
          verdict: "mixed",
          relied_on: ["c1"],
          supporting: ["c1"],
          contradicting: ["c2"],
        }),
      ],
      [
        "a real Verdict relies on nothing",
        assessment({ verdict: "well_supported", relied_on: [] }),
      ],
      [
        "the explanation invents a dose",
        assessment({ explanation: `${EXPLANATION} Most trials used 400 mg each evening.` }),
      ],
      ["the explanation is too short (schema)", assessment({ explanation: "Too short." })],
      ["the Verdict is unknown (schema)", assessment({ verdict: "probably_true" })],
    ])("%s", async (_case, response) => {
      const userId = await createTestUser(database.db);
      const { claimIds, evaluationIds } = await withClaims(userId);
      model.script("write_queries", { output: QUERIES });
      search.script({ candidates: [candidate(1), candidate(2), candidate(3)] });
      model.script("assess_claim", response);

      expect(await runEvaluation(deps, evaluationIds[0] ?? "")).toBeNull();

      const evaluation = await getLatestEvaluation(deps, userId, claimIds[0] ?? "");
      expect(evaluation).toMatchObject({
        status: "failed",
        reason: "invalid_output",
        verdict: null,
        explanation: null,
        evidence: [],
      });
    });
  });

  it("accepts a dose that appears in a relied-on excerpt", async () => {
    const userId = await createTestUser(database.db);
    const { claimIds, evaluationIds } = await withClaims(userId);
    model.script("write_queries", { output: QUERIES });
    search.script({
      candidates: [candidate(1, "Adults took 400mg of magnesium glycinate nightly."), candidate(2)],
    });
    model.script(
      "assess_claim",
      assessment({ explanation: `${EXPLANATION} The trial used 400 mg.` })
    );
    await runEvaluation(deps, evaluationIds[0] ?? "");
    expect((await getLatestEvaluation(deps, userId, claimIds[0] ?? ""))?.status).toBe("completed");
  });

  it("fails with invalid_output when no query is in English", async () => {
    const userId = await createTestUser(database.db);
    const { claimIds, evaluationIds } = await withClaims(userId);
    model.script("write_queries", { output: { queries: ["magnésium sommeil endormissement"] } });
    await runEvaluation(deps, evaluationIds[0] ?? "");
    expect(search.calls).toEqual([]);
    expect((await getLatestEvaluation(deps, userId, claimIds[0] ?? ""))?.reason).toBe(
      "invalid_output"
    );
  });

  it("sends at most 10 candidates to the model", async () => {
    const userId = await createTestUser(database.db);
    const { evaluationIds } = await withClaims(userId);
    model.script("write_queries", { output: QUERIES });
    search.script({ candidates: Array.from({ length: 14 }, (_, i) => candidate(i + 1)) });
    model.script("assess_claim", assessment());
    await runEvaluation(deps, evaluationIds[0] ?? "");
    const prompt = model.requests.find((r) => r.task === "assess_claim")?.prompt ?? "";
    expect(prompt).toContain("[c10]");
    expect(prompt).not.toContain("[c11]");
  });

  it("with AI off, sends nothing to the model or the evidence APIs", async () => {
    const userId = await createTestUser(database.db);
    const { claimIds, evaluationIds } = await withClaims(userId);
    await updateSettings(database.db, userId, { aiEnabled: false, preferredLanguage: "en" });
    await runEvaluation(deps, evaluationIds[0] ?? "");
    expect(model.requests).toEqual([]);
    expect(search.calls).toEqual([]);
    expect(await getLatestEvaluation(deps, userId, claimIds[0] ?? "")).toMatchObject({
      status: "skipped",
      reason: "ai_off",
    });
  });

  it("retries a failed search with backoff, then fails with evidence_search_error, and can be retried", async () => {
    const userId = await createTestUser(database.db);
    const { discoveryId, claimIds, evaluationIds } = await withClaims(userId);
    const id = evaluationIds[0] ?? "";
    for (const delay of [30, 120, 600]) {
      model.script("write_queries", { output: QUERIES });
      search.script({ failed: true });
      expect(await runEvaluation(deps, id)).toEqual({ retryInSeconds: delay });
      clock.advance(delay * 1000);
    }
    model.script("write_queries", { output: QUERIES });
    search.script({ failed: true });
    expect(await runEvaluation(deps, id)).toBeNull();
    expect(await getLatestEvaluation(deps, userId, claimIds[0] ?? "")).toMatchObject({
      status: "failed",
      reason: "evidence_search_error",
    });
    const line = (await getProcessing(deps, userId, discoveryId))?.steps.at(-1);
    expect(line).toMatchObject({
      kind: "evaluations",
      status: "failed",
      reason: "evidence_search_error",
    });

    // The user retries the Evaluations from the Discovery page.
    expect(await retryStep(deps, userId, discoveryId, "evaluations")).toEqual({ ok: true });
    expect(queue.take()).toEqual([{ stepId: id, delaySeconds: 0, kind: "evaluation" }]);
    model.script("write_queries", { output: QUERIES });
    search.script({ candidates: [] });
    await runEvaluation(deps, id);
    expect((await getLatestEvaluation(deps, userId, claimIds[0] ?? ""))?.verdict).toBe(
      "insufficient_evidence"
    );
    expect(await retryStep(deps, userId, discoveryId, "evaluations")).toEqual({
      ok: false,
      reason: "not_retryable",
    });
  });

  it("keeps Evaluations to their owner, and deletes them with the Discovery", async () => {
    const alice = await createTestUser(database.db);
    const bob = await createTestUser(database.db);
    const { discoveryId, claimIds, evaluationIds } = await withClaims(alice);
    model.script("write_queries", { output: QUERIES });
    search.script({ candidates: [candidate(1), candidate(2)] });
    model.script("assess_claim", assessment());
    await runEvaluation(deps, evaluationIds[0] ?? "");

    expect(await getLatestEvaluation(deps, bob, claimIds[0] ?? "")).toBeNull();
    expect(await retryStep(deps, bob, discoveryId, "evaluations")).toEqual({
      ok: false,
      reason: "not_found",
    });

    await deleteDiscovery(deps, alice, discoveryId);
    expect(await getLatestEvaluation(deps, alice, claimIds[0] ?? "")).toBeNull();
  });
});

describe("dose and language checks", () => {
  it("finds dose-like expressions, normalised", () => {
    expect(doses("Take 400 mg, or 2,5 g, or 1000 IU, 5 ml and 3 units; 10 µg.")).toEqual([
      "400mg",
      "2.5g",
      "1000iu",
      "5ml",
      "3units",
      "10µg",
    ]);
    expect(doses("in 2019, 12 grams of studies and 30 minutes")).toEqual([]);
  });

  it("recognises English queries", () => {
    expect(looksEnglish("magnesium supplementation sleep latency")).toBe(true);
    expect(looksEnglish("magnésium sommeil")).toBe(false);
    expect(looksEnglish("effet de la marche sur la glycémie")).toBe(false);
  });
});

describe("OpenAlex adapter", () => {
  function work(n: number, extra: Record<string, unknown> = {}) {
    return {
      id: `https://openalex.org/W${String(n)}`,
      title: `Work ${String(n)}`,
      publication_year: 2024,
      type: "article",
      doi: `https://doi.org/10.1234/${String(n)}`,
      authorships: [{ author: { display_name: "Ada Lovelace" } }],
      primary_location: {
        landing_page_url: `https://example.org/${String(n)}`,
        source: { display_name: "Journal" },
      },
      abstract_inverted_index: { Sleep: [0], better: [2], is: [1] },
      ...extra,
    };
  }

  function fetchReturning(byQuery: Record<string, unknown[] | "error">) {
    const urls: URL[] = [];
    const fake = (input: string | URL | Request) => {
      const url = new URL(input instanceof Request ? input.url : input);
      urls.push(url);
      const filter = url.searchParams.get("filter") ?? "";
      const key = Object.keys(byQuery).find((q) => filter.includes(q)) ?? "";
      const result = byQuery[key];
      if (result === "error" || result === undefined)
        return Promise.resolve(new Response("busy", { status: 503 }));
      return Promise.resolve(Response.json({ results: result }));
    };
    return { fetch: fake, urls };
  }

  it("rebuilds abstracts from the inverted index", () => {
    expect(abstractFromInvertedIndex({ Sleep: [0], better: [2], is: [1] })).toBe("Sleep is better");
    expect(abstractFromInvertedIndex(null)).toBe("");
  });

  it("merges queries round-robin, de-duplicates, and maps fields", async () => {
    const { fetch, urls } = fetchReturning({
      alpha: [work(1), work(2)],
      beta: [work(2), work(3)],
    });
    const search = createOpenAlexSearch({ fetch, apiKey: "k" });
    const result = await search.search(["alpha", "beta"], { limit: 10 });
    expect(result.ok && result.candidates.map((c) => c.providerId)).toEqual(["W1", "W2", "W3"]);
    expect(result.ok && result.candidates[0]).toEqual({
      provider: "openalex",
      providerId: "W1",
      title: "Work 1",
      authors: ["Ada Lovelace"],
      year: 2024,
      venue: "Journal",
      publicationType: "article",
      abstract: "Sleep is better",
      url: "https://example.org/1",
      doi: "10.1234/1",
    });
    expect(urls[0]?.searchParams.get("filter")).toBe(
      "title_and_abstract.search:alpha,has_abstract:true"
    );
    expect(urls[0]?.searchParams.get("api_key")).toBe("k");
  });

  it("keeps commas out of the filter, skips works without an abstract, and only links to web pages", async () => {
    const { fetch, urls } = fetchReturning({
      "sleep latency": [
        work(1, { abstract_inverted_index: null }),
        work(2, { primary_location: { landing_page_url: "javascript:alert(1)" } }),
      ],
    });
    const result = await createOpenAlexSearch({ fetch }).search(["sleep, latency"], { limit: 10 });
    expect(urls[0]?.searchParams.get("filter")).toBe(
      "title_and_abstract.search:sleep latency,has_abstract:true"
    );
    expect(urls[0]?.searchParams.has("api_key")).toBe(false);
    expect(result.ok && result.candidates.map((c) => [c.providerId, c.url])).toEqual([
      ["W2", "https://doi.org/10.1234/2"],
    ]);
  });

  it("uses the queries that worked, and fails only when every query failed", async () => {
    const some = fetchReturning({ good: [work(1)], bad: "error" });
    expect((await createOpenAlexSearch(some).search(["good", "bad"], { limit: 10 })).ok).toBe(true);
    const none = fetchReturning({ bad: "error" });
    expect(await createOpenAlexSearch(none).search(["bad"], { limit: 10 })).toEqual({ ok: false });
  });
});
