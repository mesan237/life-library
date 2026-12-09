import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { updateSettings } from "../account";
import { CONTENT_TOKEN_CAP } from "../ai";
import {
  captureUrl,
  deleteDiscovery,
  getDiscovery,
  getSource,
  listDiscoveries,
  normalizeUrl,
  type LibraryDependencies,
} from "../library";
import { createFakeClock, type FakeClock } from "../testing/fake-clock";
import { createFakeFetcher, type FakeFetcher } from "../testing/fake-fetcher";
import { createFakeModel, type FakeModel } from "../testing/fake-model";
import { createFakeQueue, type FakeQueue } from "../testing/fake-queue";
import { createFakeSearch } from "../testing/fake-search";
import { createTestDatabase, type TestDatabase } from "../testing/test-db";
import { createTestUser } from "../testing/users";
import {
  createExtractionRun,
  createSteps,
  getExtraction,
  getProcessing,
  queueSourceExtraction,
  RETRY_DELAYS_SECONDS,
  retryExtraction,
  runExtraction,
  type ProcessingDependencies,
} from "./index";

const PAGE = { title: "Sleep better tonight", text: "A long article about sleep. ".repeat(40) };

function discovery(n: number, claims: Array<[string, string, boolean?]> = []) {
  return {
    text: `Idea number ${String(n)} from the article, stated so it stands on its own.`,
    claims: claims.map(([text, risk, uncertain = false]) => ({
      text,
      risk,
      risk_uncertain: uncertain,
    })),
  };
}

describe("URL normalisation", () => {
  it("drops tracking parameters and the fragment, lower-cases the host, and sorts the rest", () => {
    expect(
      normalizeUrl(
        "https://Example.COM/Path/Article?utm_source=x&b=2&fbclid=abc&a=1&gclid=z&UTM_medium=y#comments"
      )
    ).toBe("https://example.com/Path/Article?a=1&b=2");
    expect(normalizeUrl("https://example.com:443/a?si=share")).toBe("https://example.com/a");
    expect(normalizeUrl("www.example.com/a")).toBe("https://www.example.com/a");
  });

  it("refuses what is not a web address", () => {
    expect(normalizeUrl("ftp://example.com/file")).toBeNull();
    expect(normalizeUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeUrl("not a url")).toBeNull();
  });
});

describe("URL Capture and extraction runs", () => {
  let database: TestDatabase;
  let clock: FakeClock;
  let model: FakeModel;
  let fetcher: FakeFetcher;
  let queue: FakeQueue;
  let deps: ProcessingDependencies;
  let library: LibraryDependencies;

  beforeAll(async () => {
    database = await createTestDatabase();
    clock = createFakeClock(new Date("2026-12-09T09:00:00Z"));
    model = createFakeModel();
    fetcher = createFakeFetcher();
    queue = createFakeQueue();
    deps = {
      db: database.db,
      clock,
      provider: model,
      models: { model: "anthropic:claude-haiku-5-5" },
      limits: { userMonthlyBudgetUsd: 1, globalMonthlyCapUsd: 8 },
      queue,
      search: createFakeSearch(),
      fetcher,
    };
    library = {
      db: database.db,
      clock,
      onDiscoveryCreated: (tx, created) => createSteps(tx, created, clock.now()),
      onUrlCaptured: async (tx, created) => {
        await createExtractionRun(tx, created, clock.now());
      },
    };
  });

  beforeEach(() => {
    queue.take();
    model.requests.length = 0;
    fetcher.urls.length = 0;
  });

  afterAll(async () => {
    await database.close();
  });

  /** Captures a URL and returns its Source id and queued extraction run id. */
  async function capture(userId: string, url = "https://example.com/sleep", note?: string) {
    clock.advance(60_000);
    const result = await captureUrl(library, userId, { url, note, idempotencyKey: randomUUID() });
    if (!result.ok) throw new Error(`capture failed: ${result.reason}`);
    if (result.created) await queueSourceExtraction(deps, userId, result.sourceId);
    const runId = queue.take().find((job) => job.kind === "extraction")?.stepId ?? "";
    return { ...result, runId };
  }

  it("creates the Source, the Capture and a pending extraction run", async () => {
    const userId = await createTestUser(database.db);
    const result = await capture(userId, "https://Example.com/sleep?utm_source=x", "Read later");
    expect(result.created).toBe(true);
    expect(result.duplicateOf).toBeNull();
    expect(result.runId).not.toBe("");
    expect(await getSource(deps, userId, result.sourceId)).toMatchObject({
      kind: "url",
      name: "https://example.com/sleep",
      url: "https://example.com/sleep",
    });
    expect(await getExtraction(deps, userId, result.sourceId)).toMatchObject({
      status: "pending",
      kind: "first",
    });
  });

  it("takes a URL captured before, even with tracking parameters, to the existing Source and runs nothing", async () => {
    const userId = await createTestUser(database.db);
    const first = await capture(userId, "https://example.com/sleep");
    const firstCapturedAt = clock.now();
    const again = await capture(
      userId,
      "https://EXAMPLE.com/sleep?utm_campaign=newsletter&fbclid=123#top",
      "Shared by a friend"
    );
    expect(again).toMatchObject({
      ok: true,
      sourceId: first.sourceId,
      created: false,
      duplicateOf: { capturedAt: firstCapturedAt },
      runId: "",
    });
    expect(fetcher.urls).toEqual([]);
  });

  it("handles the same form sent twice once", async () => {
    const userId = await createTestUser(database.db);
    const key = randomUUID();
    const input = { url: "https://example.com/once", idempotencyKey: key };
    const first = await captureUrl(library, userId, input);
    const second = await captureUrl(library, userId, input);
    expect(first.ok && second.ok && second.sourceId === first.sourceId).toBe(true);
    expect(second).toMatchObject({ created: false, duplicateOf: null });
  });

  it("refuses something that is not a web address", async () => {
    const userId = await createTestUser(database.db);
    expect(
      await captureUrl(library, userId, { url: "mailto:a@b.c", idempotencyKey: randomUUID() })
    ).toEqual({ ok: false, reason: "url_invalid" });
  });

  it("extracts Discoveries with their Claims, names the Source, and starts their processing", async () => {
    const userId = await createTestUser(database.db);
    const { sourceId, runId } = await capture(userId);
    fetcher.script(PAGE);
    model.script("extract_discoveries", {
      output: {
        language: "en",
        discoveries: [
          discovery(1, [["A cool bedroom shortens time to fall asleep", "low"]]),
          discovery(2, [["Melatonin supplements help jet lag", "elevated", true]]),
        ],
      },
    });

    expect(await runExtraction(deps, runId)).toBeNull();

    expect(fetcher.urls).toEqual(["https://example.com/sleep"]);
    expect(model.requests[0]?.prompt).toContain("<title>\nSleep better tonight\n</title>");
    expect(await getExtraction(deps, userId, sourceId)).toMatchObject({
      status: "completed",
      discoveryCount: 2,
      truncated: false,
    });
    expect((await getSource(deps, userId, sourceId))?.name).toBe("Sleep better tonight");

    const rows = (await listDiscoveries(deps, userId, { sourceId })).discoveries;
    // Newest first lists keep extraction order.
    expect(rows.map((row) => [row.author, row.text.slice(0, 14)])).toEqual([
      ["ai", "Idea number 1 "],
      ["ai", "Idea number 2 "],
    ]);
    const second = await getDiscovery(deps, userId, rows[1]?.id ?? "");
    expect(second?.source?.name).toBe("Sleep better tonight");
    expect(second?.claims.map((c) => [c.text, c.riskLevel])).toEqual([
      ["Melatonin supplements help jet lag", "high"],
    ]);
    // The Claims step is done; categorization and Summary are queued, and each Claim's Evaluation too.
    const processing = await getProcessing(deps, userId, rows[0]?.id ?? "");
    expect(processing?.steps.map((s) => [s.kind, s.status])).toEqual([
      ["claims", "completed"],
      ["categorization", "pending"],
      ["summary", "pending"],
      ["evaluations", "pending"],
    ]);
    const jobs = queue.take();
    expect(jobs.filter((job) => job.kind === undefined)).toHaveLength(4);
    expect(jobs.filter((job) => job.kind === "evaluation")).toHaveLength(2);
  });

  it("completes with no Discoveries when the page holds none", async () => {
    const userId = await createTestUser(database.db);
    const { sourceId, runId } = await capture(userId);
    fetcher.script(PAGE);
    model.script("extract_discoveries", { output: { language: "en", discoveries: [] } });
    await runExtraction(deps, runId);
    expect(await getExtraction(deps, userId, sourceId)).toMatchObject({
      status: "completed",
      discoveryCount: 0,
    });
  });

  it("keeps the 10 most significant when the model returns more", async () => {
    const userId = await createTestUser(database.db);
    const { sourceId, runId } = await capture(userId);
    fetcher.script(PAGE);
    model.script("extract_discoveries", {
      output: {
        language: "en",
        discoveries: Array.from({ length: 12 }, (_, i) => discovery(i + 1)),
      },
    });
    await runExtraction(deps, runId);
    const rows = (await listDiscoveries(deps, userId, { sourceId })).discoveries;
    expect(rows).toHaveLength(10);
    expect(rows.at(-1)?.text).toMatch(/^Idea number 10 /);
  });

  it("cuts very long content at the token cap and records it", async () => {
    const userId = await createTestUser(database.db);
    const { sourceId, runId } = await capture(userId);
    const paragraph = "word ".repeat(2000).trim();
    fetcher.script({
      title: "Long read",
      text: Array.from({ length: 30 }, () => paragraph).join("\n\n"),
    });
    model.script("extract_discoveries", {
      output: { language: "en", discoveries: [discovery(1)] },
    });
    await runExtraction(deps, runId);

    const prompt = model.requests[0]?.prompt ?? "";
    const content = prompt.slice(prompt.indexOf("<content>"));
    expect(content.length).toBeLessThan(CONTENT_TOKEN_CAP * 4 + 100);
    expect(content.trimEnd().endsWith("word\n</content>")).toBe(true);
    expect(model.requests[0]?.system).toContain("The content was cut");
    expect(await getExtraction(deps, userId, sourceId)).toMatchObject({ truncated: true });
  });

  it("skips the run with the reason when the page cannot be read, keeping the Source", async () => {
    const userId = await createTestUser(database.db);
    const { sourceId, runId } = await capture(userId);
    fetcher.script("content_blocked");
    await runExtraction(deps, runId);
    expect(model.requests).toEqual([]);
    expect(await getExtraction(deps, userId, sourceId)).toMatchObject({
      status: "skipped",
      reason: "content_blocked",
    });
    expect(await getSource(deps, userId, sourceId)).not.toBeNull();
  });

  it("retries a page that timed out, then fails", async () => {
    const userId = await createTestUser(database.db);
    const { sourceId, runId } = await capture(userId);
    for (const delay of RETRY_DELAYS_SECONDS) {
      fetcher.script("content_timeout");
      expect(await runExtraction(deps, runId)).toEqual({ retryInSeconds: delay });
      clock.advance(delay * 1000);
    }
    fetcher.script("content_timeout");
    await runExtraction(deps, runId);
    expect(await getExtraction(deps, userId, sourceId)).toMatchObject({
      status: "failed",
      reason: "content_timeout",
    });
  });

  it("fails with invalid_output, saving nothing, when the output fails the schema", async () => {
    const userId = await createTestUser(database.db);
    const { sourceId, runId } = await capture(userId);
    fetcher.script(PAGE);
    model.script("extract_discoveries", {
      output: { language: "en", discoveries: [{ text: "Too short", claims: [] }] },
    });
    await runExtraction(deps, runId);
    expect(await getExtraction(deps, userId, sourceId)).toMatchObject({
      status: "failed",
      reason: "invalid_output",
    });
    expect((await listDiscoveries(deps, userId, { sourceId })).discoveries).toEqual([]);
  });

  it("with AI off, fetches nothing and skips the run", async () => {
    const userId = await createTestUser(database.db);
    await updateSettings(database.db, userId, { aiEnabled: false, preferredLanguage: "en" });
    const { sourceId, runId } = await capture(userId);
    await runExtraction(deps, runId);
    expect(fetcher.urls).toEqual([]);
    expect(await getExtraction(deps, userId, sourceId)).toMatchObject({
      status: "skipped",
      reason: "ai_off",
    });
  });

  it("keeps each user's Sources apart, and keeps the Source when a Discovery is deleted", async () => {
    const alice = await createTestUser(database.db);
    const bob = await createTestUser(database.db);
    const mine = await capture(alice, "https://example.com/shared");
    const theirs = await capture(bob, "https://example.com/shared");
    expect(theirs.created).toBe(true);
    expect(theirs.sourceId).not.toBe(mine.sourceId);
    expect(await getExtraction(deps, bob, mine.sourceId)).toBeNull();

    fetcher.script(PAGE);
    model.script("extract_discoveries", {
      output: { language: "en", discoveries: [discovery(1)] },
    });
    await runExtraction(deps, mine.runId);
    const [row] = (await listDiscoveries(deps, alice, { sourceId: mine.sourceId })).discoveries;
    await deleteDiscovery(deps, alice, row?.id ?? "");
    expect(await getSource(deps, alice, mine.sourceId)).not.toBeNull();
  });
  it("lets the user retry a run that failed or was skipped, and only then", async () => {
    const userId = await createTestUser(database.db);
    const { sourceId, runId } = await capture(userId);
    expect(await retryExtraction(deps, userId, sourceId)).toBe(false); // Still pending.
    fetcher.script("content_blocked");
    await runExtraction(deps, runId);

    expect(await retryExtraction(deps, userId, sourceId)).toBe(true);
    expect(queue.take()).toEqual([{ stepId: runId, delaySeconds: 0, kind: "extraction" }]);
    fetcher.script(PAGE);
    model.script("extract_discoveries", {
      output: { language: "en", discoveries: [discovery(1)] },
    });
    await runExtraction(deps, runId);
    expect(await getExtraction(deps, userId, sourceId)).toMatchObject({
      status: "completed",
      discoveryCount: 1,
    });
    const bob = await createTestUser(database.db);
    expect(await retryExtraction(deps, bob, sourceId)).toBe(false);
  });
});
