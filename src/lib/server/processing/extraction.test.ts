import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { updateSettings } from "../account";
import { CONTENT_TOKEN_CAP } from "../ai";
import {
  captureText,
  captureUrl,
  deleteDiscovery,
  getDiscovery,
  getSource,
  listDiscoveries,
  normalizeUrl,
  type LibraryDependencies,
} from "../library";
import { youtubeVideoId } from "../../youtube";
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
  requestExtraction,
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

describe("YouTube links", () => {
  it.each([
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://youtube.com/watch?v=dQw4w9WgXcQ&t=42s&si=abc",
    "https://m.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://youtu.be/dQw4w9WgXcQ?si=share",
    "youtu.be/dQw4w9WgXcQ",
    "https://www.youtube.com/shorts/dQw4w9WgXcQ",
    "https://www.youtube.com/embed/dQw4w9WgXcQ",
    "https://music.youtube.com/watch?v=dQw4w9WgXcQ",
  ])("recognises %s and normalises it to one form", (url) => {
    expect(youtubeVideoId(url)).toBe("dQw4w9WgXcQ");
    expect(normalizeUrl(url)).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  });

  it.each([
    "https://www.youtube.com/@RickAstleyYT",
    "https://www.youtube.com/watch?v=short",
    "https://notyoutube.com/watch?v=dQw4w9WgXcQ",
    "https://example.com/youtu.be/dQw4w9WgXcQ",
  ])("does not mistake %s for a video", (url) => {
    expect(youtubeVideoId(url)).toBeNull();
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
  async function capture(
    userId: string,
    url = "https://example.com/sleep",
    note?: string,
    transcript?: string
  ) {
    clock.advance(60_000);
    const result = await captureUrl(library, userId, {
      url,
      note,
      transcript,
      idempotencyKey: randomUUID(),
    });
    if (!result.ok) throw new Error(`capture failed: ${result.reason}`);
    if (result.extracting) await queueSourceExtraction(deps, userId, result.sourceId);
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

  describe("YouTube videos", () => {
    const VIDEO = { title: "How sleep works", channel: "Science Channel" };
    const TRANSCRIPT = "Today we look at why a cool room helps you sleep. ".repeat(30);

    it("saves the title and channel, and without a transcript skips with content_unsupported", async () => {
      const userId = await createTestUser(database.db);
      const { sourceId, runId } = await capture(userId, "https://youtu.be/dQw4w9WgXcQ?si=x");
      fetcher.scriptVideo(VIDEO);
      await runExtraction(deps, runId);

      // Only oEmbed is asked: never the video page or its captions.
      expect(fetcher.urls).toEqual(["https://www.youtube.com/watch?v=dQw4w9WgXcQ"]);
      expect(model.requests).toEqual([]);
      expect(await getSource(deps, userId, sourceId)).toMatchObject({
        name: "How sleep works",
        author: "Science Channel",
        url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      });
      expect(await getExtraction(deps, userId, sourceId)).toMatchObject({
        status: "skipped",
        reason: "content_unsupported",
      });
    });

    it("extracts from a pasted transcript", async () => {
      const userId = await createTestUser(database.db);
      const { sourceId, runId } = await capture(
        userId,
        "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        undefined,
        TRANSCRIPT
      );
      fetcher.scriptVideo(VIDEO);
      model.script("extract_discoveries", {
        output: { language: "en", discoveries: [discovery(1)] },
      });
      await runExtraction(deps, runId);

      const request = model.requests[0];
      expect(request?.system).toContain("video transcript");
      expect(request?.prompt).toContain("Today we look at why a cool room helps you sleep.");
      expect(request?.prompt).toContain("How sleep works (Science Channel)");
      expect(await getExtraction(deps, userId, sourceId)).toMatchObject({
        status: "completed",
        discoveryCount: 1,
      });
    });

    it("starts a new run when a transcript is pasted for a video captured before", async () => {
      const userId = await createTestUser(database.db);
      const first = await capture(userId, "https://www.youtube.com/watch?v=dQw4w9WgXcQ");
      fetcher.scriptVideo(VIDEO);
      await runExtraction(deps, first.runId);

      const again = await capture(userId, "https://youtu.be/dQw4w9WgXcQ", undefined, TRANSCRIPT);
      expect(again).toMatchObject({ sourceId: first.sourceId, extracting: true });
      expect(again.duplicateOf).not.toBeNull();
      expect(again.runId).not.toBe(first.runId);
      fetcher.scriptVideo(VIDEO);
      model.script("extract_discoveries", {
        output: { language: "en", discoveries: [discovery(1), discovery(2)] },
      });
      await runExtraction(deps, again.runId);
      expect(await getExtraction(deps, userId, first.sourceId)).toMatchObject({
        status: "completed",
        discoveryCount: 2,
      });
    });

    it("refuses a transcript that is far too long", async () => {
      const userId = await createTestUser(database.db);
      expect(
        await captureUrl(library, userId, {
          url: "https://youtu.be/dQw4w9WgXcQ",
          transcript: "x".repeat(500_001),
          idempotencyKey: randomUUID(),
        })
      ).toEqual({ ok: false, reason: "transcript_too_long" });
    });
  });

  it("extracts from a PDF like an article, telling the model it is a PDF", async () => {
    const userId = await createTestUser(database.db);
    const { sourceId, runId } = await capture(userId, "https://example.org/report.pdf");
    fetcher.script({ kind: "pdf", title: "Sleep report 2026", text: PAGE.text });
    model.script("extract_discoveries", {
      output: { language: "en", discoveries: [discovery(1)] },
    });
    await runExtraction(deps, runId);
    expect(model.requests[0]?.system).toContain("PDF document");
    expect((await getSource(deps, userId, sourceId))?.name).toBe("Sleep report 2026");
  });

  describe("find more and re-extract", () => {
    /** A Source whose first run completed with the given Discoveries. */
    async function extracted(userId: string, count: number) {
      const captured = await capture(userId, "https://example.com/long-read");
      fetcher.script(PAGE);
      model.script("extract_discoveries", {
        output: {
          language: "en",
          discoveries: Array.from({ length: count }, (_, i) => discovery(i + 1)),
        },
      });
      await runExtraction(deps, captured.runId);
      queue.take();
      model.requests.length = 0;
      // A later request happens later: the Source shows the latest run.
      clock.advance(60_000);
      return captured.sourceId;
    }

    async function texts(userId: string, sourceId: string) {
      return (await listDiscoveries(deps, userId, { sourceId })).discoveries.map((d) =>
        d.text.slice(0, 15)
      );
    }

    it("finds more: sends the existing Discoveries, drops exact repeats, and keeps every one", async () => {
      const userId = await createTestUser(database.db);
      const sourceId = await extracted(userId, 2);

      expect(await requestExtraction(deps, userId, sourceId, "find_more")).toEqual({ ok: true });
      const [job] = queue.take();
      expect(job?.kind).toBe("extraction");
      expect(await getExtraction(deps, userId, sourceId)).toMatchObject({
        status: "pending",
        kind: "find_more",
      });

      fetcher.script(PAGE);
      // The model repeats idea 2 word for word, and finds idea 3.
      model.script("extract_discoveries", {
        output: { language: "en", discoveries: [discovery(2), discovery(3)] },
      });
      await runExtraction(deps, job?.stepId ?? "");

      const prompt = model.requests[0]?.prompt ?? "";
      expect(prompt).toContain("<existing>");
      expect(prompt).toContain(discovery(1).text);
      expect(model.requests[0]?.system).toContain("Skip every idea already listed");
      expect(await getExtraction(deps, userId, sourceId)).toMatchObject({
        status: "completed",
        kind: "find_more",
        discoveryCount: 1,
      });
      expect((await texts(userId, sourceId)).sort()).toEqual([
        "Idea number 1 f",
        "Idea number 2 f",
        "Idea number 3 f",
      ]);
    });

    it("re-extracts: fetches the content again, adds new Discoveries and keeps the old ones", async () => {
      const userId = await createTestUser(database.db);
      const sourceId = await extracted(userId, 2);
      expect(await requestExtraction(deps, userId, sourceId, "re_extract")).toEqual({ ok: true });
      const [job] = queue.take();

      fetcher.script({ title: "Sleep better tonight, updated", text: PAGE.text });
      model.script("extract_discoveries", {
        output: { language: "en", discoveries: [discovery(1), discovery(4)] },
      });
      await runExtraction(deps, job?.stepId ?? "");

      expect(fetcher.urls.at(-1)).toBe("https://example.com/long-read");
      // A fresh extraction: the model is not told what exists, but repeats are still dropped.
      expect(model.requests[0]?.prompt).not.toContain("<existing>");
      expect(await getExtraction(deps, userId, sourceId)).toMatchObject({
        status: "completed",
        kind: "re_extract",
        discoveryCount: 1,
      });
      expect((await texts(userId, sourceId)).sort()).toEqual([
        "Idea number 1 f",
        "Idea number 2 f",
        "Idea number 4 f",
      ]);
    });

    it("keeps existing Discoveries when a later run fails or finds nothing", async () => {
      const userId = await createTestUser(database.db);
      const sourceId = await extracted(userId, 3);
      await requestExtraction(deps, userId, sourceId, "re_extract");
      const [job] = queue.take();
      fetcher.script("content_blocked");
      await runExtraction(deps, job?.stepId ?? "");
      expect(await getExtraction(deps, userId, sourceId)).toMatchObject({
        status: "skipped",
        reason: "content_blocked",
        kind: "re_extract",
      });
      expect(await texts(userId, sourceId)).toHaveLength(3);
    });

    it("refuses while a run is waiting, before any run completed, with AI off, and for a Source named by hand", async () => {
      const userId = await createTestUser(database.db);
      const pending = await capture(userId, "https://example.com/pending");
      expect(await requestExtraction(deps, userId, pending.sourceId, "re_extract")).toEqual({
        ok: false,
        reason: "in_progress",
      });

      fetcher.script("content_blocked");
      await runExtraction(deps, pending.runId);
      expect(await requestExtraction(deps, userId, pending.sourceId, "find_more")).toEqual({
        ok: false,
        reason: "nothing_extracted_yet",
      });
      // Re-extract is how an unreadable page is tried again on purpose.
      expect(await requestExtraction(deps, userId, pending.sourceId, "re_extract")).toEqual({
        ok: true,
      });
      queue.take();

      const named = await captureText(library, userId, {
        text: "Grandma's advice",
        source: { kind: "person", name: "Grandma" },
        idempotencyKey: randomUUID(),
      });
      const namedSourceId =
        (named.ok && named.discoveryId
          ? (await getDiscovery(deps, userId, named.discoveryId))?.source?.id
          : undefined) ?? "";
      expect(await requestExtraction(deps, userId, namedSourceId, "re_extract")).toEqual({
        ok: false,
        reason: "not_found",
      });

      const sourceId = await extracted(userId, 1);
      await updateSettings(database.db, userId, { aiEnabled: false, preferredLanguage: "en" });
      expect(await requestExtraction(deps, userId, sourceId, "find_more")).toEqual({
        ok: false,
        reason: "ai_off",
      });
      expect(queue.sent).toEqual([]);
    });

    it("keeps each user's Sources to themselves", async () => {
      const alice = await createTestUser(database.db);
      const bob = await createTestUser(database.db);
      const sourceId = await extracted(alice, 1);
      expect(await requestExtraction(deps, bob, sourceId, "find_more")).toEqual({
        ok: false,
        reason: "not_found",
      });
      expect(queue.sent).toEqual([]);
    });
  });
});
