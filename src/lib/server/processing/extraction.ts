// Processing module: extraction runs for URL Captures (M1 spec, "Capture as a
// stored record"; AI spec §3.1). A run fetches the page, asks the model for at
// most 10 Discoveries, and saves them with their Claims in one transaction; each
// Discovery then gets its own processing steps and Evaluations.
import { randomUUID } from "node:crypto";
import { and, desc, eq, lt, lte } from "drizzle-orm";
import { getSettings } from "../account";
import { capContent, extractDiscoveries, MAX_DISCOVERIES, runTask } from "../ai";
import type { Database } from "../db";
import { extractionRuns, type RUN_KINDS, type STEP_STATUSES } from "../db/schema";
import { createEvaluations } from "../evaluation";
import { youtubeVideoId } from "../../youtube";
import {
  describeVideoSource,
  extractedTexts,
  getUrlCapture,
  latestUrlCaptureOf,
  nameSourceFromTitle,
  saveExtractedDiscoveries,
} from "../library";
import { log } from "../log";
import { createSteps, queueDiscovery, type ProcessingDependencies } from "./index";
import {
  afterFailure,
  EARLY_TOLERANCE_MS,
  LOST_JOB_AFTER_MS,
  STUCK_AFTER_MS,
  type WorkReason,
} from "./lifecycle";

export type RunKind = (typeof RUN_KINDS)[number];

/**
 * Creates the pending extraction run of a new URL Capture. Meant to run inside
 * the transaction that creates the Capture (Library's `onUrlCaptured`).
 */
export async function createExtractionRun(
  db: Database,
  { userId, captureId, sourceId }: { userId: string; captureId: string; sourceId: string },
  now: Date,
  kind: RunKind = "first"
): Promise<string> {
  const id = randomUUID();
  await db.insert(extractionRuns).values({
    id,
    userId,
    captureId,
    sourceId,
    kind,
    nextAttemptAt: now,
    createdAt: now,
    updatedAt: now,
  });
  return id;
}

/** Queues every pending extraction run of one of the user's Sources that is due. */
export async function queueSourceExtraction(
  { db, clock, queue }: Pick<ProcessingDependencies, "db" | "clock" | "queue">,
  userId: string,
  sourceId: string
): Promise<void> {
  const runs = await db
    .select({ id: extractionRuns.id })
    .from(extractionRuns)
    .where(
      and(
        eq(extractionRuns.userId, userId),
        eq(extractionRuns.sourceId, sourceId),
        eq(extractionRuns.status, "pending"),
        lte(extractionRuns.nextAttemptAt, clock.now())
      )
    );
  for (const run of runs) await queue.send(run.id, { kind: "extraction" });
}

type Content =
  | {
      ok: true;
      kind: "article" | "pdf" | "youtube";
      title: string | null;
      text: string;
      url: string;
    }
  | { ok: false; reason: WorkReason };

/**
 * What the run reads. A YouTube video: its title and channel from oEmbed, and
 * the transcript the user pasted; without one there is nothing to read (P5:
 * captions are never fetched). Anything else: the page or PDF itself.
 */
async function readContent(
  deps: ProcessingDependencies,
  userId: string,
  sourceId: string,
  capture: { url: string; transcript: string | null }
): Promise<Content> {
  const { db } = deps;
  const videoId = youtubeVideoId(capture.url);
  if (videoId) {
    const video = await deps.fetcher.videoInfo(capture.url);
    if (!video.ok) return video;
    await describeVideoSource({ db }, userId, sourceId, video);
    if (!capture.transcript?.trim()) return { ok: false, reason: "content_unsupported" };
    return {
      ok: true,
      kind: "youtube",
      title: video.channel ? `${video.title} (${video.channel})` : video.title,
      text: capture.transcript,
      url: capture.url,
    };
  }
  const fetched = await deps.fetcher.fetch(capture.url);
  if (!fetched.ok) return fetched;
  if (fetched.content.title)
    await nameSourceFromTitle({ db }, userId, sourceId, fetched.content.title);
  return {
    ok: true,
    kind: fetched.content.kind,
    title: fetched.content.title,
    text: fetched.content.text,
    url: fetched.content.finalUrl,
  };
}

/**
 * Runs one extraction run. Returns the delay before an automatic retry when
 * one was scheduled (a timeout, or a provider error).
 */
export async function runExtraction(
  deps: ProcessingDependencies,
  runId: string
): Promise<{ retryInSeconds: number } | null> {
  const { db, clock } = deps;
  const now = clock.now();
  const [run] = await db
    .update(extractionRuns)
    .set({ status: "running", updatedAt: now })
    .where(
      and(
        eq(extractionRuns.id, runId),
        eq(extractionRuns.status, "pending"),
        lte(extractionRuns.nextAttemptAt, new Date(now.getTime() + EARLY_TOLERANCE_MS))
      )
    )
    .returning();
  if (!run) return null; // Already handled, not due yet, or deleted.

  const { userId, captureId, sourceId } = run;
  const fail = async (reason: WorkReason) => {
    const next = afterFailure(reason, run.retries, clock.now());
    await db.update(extractionRuns).set(next.set).where(eq(extractionRuns.id, runId));
    log.warn("extraction.attempt_failed", {
      status: next.set.status,
      reason,
      retries: run.retries,
    });
    return next.retryInSeconds === null ? null : { retryInSeconds: next.retryInSeconds };
  };

  const [settings, capture] = await Promise.all([
    getSettings(db, userId),
    getUrlCapture({ db }, userId, captureId),
  ]);
  if (!settings || !capture) return null;
  // With AI off nothing is extracted, so the page is not fetched either.
  if (settings.deletionScheduled) return fail("account_deletion");
  if (!settings.aiEnabled) return fail("ai_off");

  log.info("extraction.started", { kind: run.kind, retries: run.retries });
  const content = await readContent(deps, userId, sourceId, capture);
  if (!content.ok) return fail(content.reason);
  log.info("extraction.content_read", { kind: content.kind, characters: content.text.length });

  const { text, truncated } = capContent(content.text);
  // Discoveries this Source already has: "find more" asks the model to skip them, and
  // every later run drops word-for-word repeats, so nothing is duplicated.
  const already = run.kind === "first" ? [] : await extractedTexts({ db }, userId, sourceId);
  const existing = run.kind === "find_more" ? already : [];
  const result = await runTask(
    deps,
    extractDiscoveries,
    {
      title: content.title,
      url: content.url,
      kind: content.kind,
      content: text,
      truncated,
      existing,
    },
    { id: userId, ...settings }
  );
  if (!result.ok) return fail(result.reason);

  // "Find more" drops anything it already had, word for word (AI spec §3.1 checks).
  const known = new Set(already);
  const found = result.value.discoveries
    .filter((discovery) => !known.has(discovery.text))
    .slice(0, MAX_DISCOVERIES);

  const created = await db.transaction(async (tx) => {
    const saved = await saveExtractedDiscoveries(
      { db: tx, clock },
      userId,
      { captureId, sourceId, language: result.value.language },
      found
    );
    const evaluationIds: string[] = [];
    for (const { discoveryId, claimIds } of saved) {
      await createSteps(tx, { userId, discoveryId }, clock.now(), { claimsDone: true });
      evaluationIds.push(...(await createEvaluations(tx, userId, claimIds, clock.now())));
    }
    await tx
      .update(extractionRuns)
      .set({
        status: "completed",
        reason: null,
        truncated,
        discoveryCount: saved.length,
        promptVersion: result.promptVersion,
        updatedAt: clock.now(),
      })
      .where(eq(extractionRuns.id, runId));
    return { discoveryIds: saved.map((item) => item.discoveryId), evaluationIds };
  });

  log.info("extraction.completed", { discoveries: created.discoveryIds.length, truncated });
  for (const discoveryId of created.discoveryIds) await queueDiscovery(deps, userId, discoveryId);
  for (const id of created.evaluationIds) await deps.queue.send(id, { kind: "evaluation" });
  return null;
}

export type Extraction = {
  status: (typeof STEP_STATUSES)[number];
  /** Shown when the run failed or was skipped, or is paused by the global cap. */
  reason: WorkReason | null;
  kind: RunKind;
  truncated: boolean;
  discoveryCount: number | null;
  createdAt: Date;
  /** Some run of this Source completed: "find more" is possible. */
  anyCompleted: boolean;
};

/** The latest extraction run of one of the user's Sources; null if it never had one. */
export async function getExtraction(
  { db }: { db: Database },
  userId: string,
  sourceId: string
): Promise<Extraction | null> {
  const runs = await db
    .select()
    .from(extractionRuns)
    .where(and(eq(extractionRuns.userId, userId), eq(extractionRuns.sourceId, sourceId)))
    .orderBy(desc(extractionRuns.createdAt), desc(extractionRuns.id));
  const run = runs[0];
  if (!run) return null;
  const shown =
    run.status === "failed" ||
    run.status === "skipped" ||
    (run.status === "pending" && run.reason === "global_cap_reached");
  return {
    status: run.status,
    reason: shown ? (run.reason as WorkReason | null) : null,
    kind: run.kind,
    truncated: run.truncated,
    discoveryCount: run.discoveryCount,
    createdAt: run.createdAt,
    anyCompleted: runs.some((each) => each.status === "completed"),
  };
}

/** Recovers extraction runs whose job was lost, as the sweep does for steps. Returns ids to queue. */
export async function sweepExtractions({
  db,
  clock,
}: Pick<ProcessingDependencies, "db" | "clock">): Promise<string[]> {
  const now = clock.now().getTime();
  const recovered = await db
    .update(extractionRuns)
    .set({ status: "pending", nextAttemptAt: new Date(now), updatedAt: new Date(now) })
    .where(
      and(
        eq(extractionRuns.status, "running"),
        lt(extractionRuns.updatedAt, new Date(now - STUCK_AFTER_MS))
      )
    )
    .returning({ id: extractionRuns.id });
  const lost = await db
    .select({ id: extractionRuns.id })
    .from(extractionRuns)
    .where(
      and(
        eq(extractionRuns.status, "pending"),
        lt(extractionRuns.nextAttemptAt, new Date(now - LOST_JOB_AFTER_MS))
      )
    )
    .limit(500);
  return [...recovered, ...lost].map((row) => row.id);
}

/**
 * Resets the latest extraction run of one of the user's Sources if it failed
 * or was skipped, and queues it (UX spec §4: Retry). False if there was nothing to retry.
 */
export async function retryExtraction(
  { db, clock, queue }: Pick<ProcessingDependencies, "db" | "clock" | "queue">,
  userId: string,
  sourceId: string
): Promise<boolean> {
  const [latest] = await db
    .select({ id: extractionRuns.id, status: extractionRuns.status })
    .from(extractionRuns)
    .where(and(eq(extractionRuns.userId, userId), eq(extractionRuns.sourceId, sourceId)))
    .orderBy(desc(extractionRuns.createdAt), desc(extractionRuns.id))
    .limit(1);
  if (latest?.status !== "failed" && latest?.status !== "skipped") return false;
  const now = clock.now();
  await db
    .update(extractionRuns)
    .set({ status: "pending", reason: null, retries: 0, nextAttemptAt: now, updatedAt: now })
    .where(eq(extractionRuns.id, latest.id));
  await queue.send(latest.id, { kind: "extraction" });
  return true;
}

export type RequestExtractionFailure =
  "not_found" | "ai_off" | "in_progress" | "nothing_extracted_yet";

/**
 * "Find more" or "Re-extract" on one of the user's Sources (stories 25, 27):
 * adds an extraction run, which uses quota like any run, and queues it.
 * Existing Discoveries are always kept. Refused while a run is waiting or
 * running, when AI is off, and (for "find more") until a run has completed.
 */
export async function requestExtraction(
  { db, clock, queue }: Pick<ProcessingDependencies, "db" | "clock" | "queue">,
  userId: string,
  sourceId: string,
  kind: "find_more" | "re_extract"
): Promise<{ ok: true } | { ok: false; reason: RequestExtractionFailure }> {
  const [captureId, settings, runs] = await Promise.all([
    latestUrlCaptureOf({ db }, userId, sourceId),
    getSettings(db, userId),
    db
      .select({ status: extractionRuns.status })
      .from(extractionRuns)
      .where(and(eq(extractionRuns.userId, userId), eq(extractionRuns.sourceId, sourceId))),
  ]);
  if (!captureId || !settings) return { ok: false, reason: "not_found" };
  if (!settings.aiEnabled) return { ok: false, reason: "ai_off" };
  if (runs.some((run) => run.status === "pending" || run.status === "running"))
    return { ok: false, reason: "in_progress" };
  if (kind === "find_more" && !runs.some((run) => run.status === "completed"))
    return { ok: false, reason: "nothing_extracted_yet" };
  const runId = await createExtractionRun(db, { userId, captureId, sourceId }, clock.now(), kind);
  await queue.send(runId, { kind: "extraction" });
  return { ok: true };
}
