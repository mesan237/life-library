// Processing module: the per-Discovery chain of steps (ARCHITECTURE, principle 2;
// M1 spec, "Processing steps and statuses"). Steps are rows; queue jobs only say
// "run step X", and running a step starts by claiming it, so a job delivered
// twice does nothing the second time.
import { randomUUID } from "node:crypto";
import { and, eq, inArray, lt, lte } from "drizzle-orm";
import { getSettings } from "../account";
import {
  categorize,
  extractClaims,
  runTask,
  summarize,
  type GatewayDependencies,
  type UserContext,
} from "../ai";
import {
  afterFailure,
  EARLY_TOLERANCE_MS,
  LOST_JOB_AFTER_MS,
  RETRY_DELAYS_SECONDS,
  STUCK_AFTER_MS,
  type WorkReason,
} from "./lifecycle";
import type { Database } from "../db";
import { processingSteps, STEP_KINDS, type STEP_STATUSES } from "../db/schema";
import {
  getDiscovery,
  listCategories,
  listTags,
  saveCategorization,
  saveClaims,
  saveSummary,
  type Discovery,
} from "../library";
import type { ContentFetcher } from "../fetcher";
import { sweepExtractions } from "./extraction";
import { log } from "../log";
import {
  createEvaluations,
  latestEvaluations,
  requestEvaluation,
  retryEvaluations,
  runEvaluation,
  sweepEvaluations,
  type EvidenceSearch,
} from "../evaluation";
import { claimIdsOf, getClaim } from "../library";
import { sweepRiskChecks, sweepSuggestions } from "../practice";

export type StepKind = (typeof STEP_KINDS)[number];
export type StepStatus = (typeof STEP_STATUSES)[number];
export type ProcessingStatus = StepStatus;
export { STEP_KINDS };

/** Reason codes a step can store (AI spec §4). */
export type StepReason = WorkReason;
export { RETRY_DELAYS_SECONDS };
export { runEvaluation };

/**
 * Sends "run this step", "run this Evaluation", "run this extraction run" or
 * "run this Practice's risk check" jobs. Production: pg-boss (./queue.ts). Tests: a list.
 */
export type ProcessingQueue = {
  send(
    id: string,
    options?: {
      delaySeconds?: number;
      kind?:
        | "step"
        | "evaluation"
        | "extraction"
        | "risk_check"
        | "suggestions"
        | "embedding"
        | "question";
    }
  ): Promise<void>;
};

export type ProcessingDependencies = GatewayDependencies & {
  queue: ProcessingQueue;
  /** Search by meaning is on (M3, P56): new Discoveries and saved Summaries queue an embedding job. */
  embeddings?: boolean | undefined;
  search: EvidenceSearch;
  fetcher: ContentFetcher;
};

/** What a step produced: a result to save with the step's completion, or a reason it did not. */
type StepOutcome =
  | {
      ok: true;
      promptVersion: string | null;
      /** Saves the result; returns ids of Evaluations it created, to queue after the commit. */
      save: (tx: Database) => Promise<string[] | undefined>;
    }
  | { ok: false; reason: StepReason };

type StepContext = { discovery: Discovery; user: UserContext };

/** What each step kind does. Claims and Summary depend only on the Discovery, so they run in parallel. */
const STEPS: Record<
  StepKind,
  (deps: ProcessingDependencies, context: StepContext) => Promise<StepOutcome>
> = {
  async claims(deps, { discovery, user }) {
    // Claims of AI-written Discoveries come from their extraction run (M1 spec, step 1).
    if (discovery.author === "ai")
      return { ok: true, promptVersion: null, save: () => Promise.resolve(undefined) };
    // The Capture text only: the Note is the user's commentary (AI spec §3.2).
    const result = await runTask(deps, extractClaims, { text: discovery.text }, user);
    if (!result.ok) return result;
    return {
      ok: true,
      promptVersion: result.promptVersion,
      // Each Claim gets its Evaluation in the same transaction (M1 spec, step 4).
      save: async (tx) => {
        const claimIds = await saveClaims(
          { db: tx, clock: deps.clock },
          user.id,
          discovery.id,
          result.value
        );
        return createEvaluations(tx, user.id, claimIds ?? [], deps.clock.now());
      },
    };
  },
  async categorization(deps, { discovery, user }) {
    const [categories, tags] = await Promise.all([
      listCategories(deps, user.id),
      listTags(deps, user.id, { limit: 50 }),
    ]);
    // Short local ids for the model, mapped back to the user's Categories.
    const local = categories.map((category, index) => ({
      id: `c${String(index + 1)}`,
      name: category.name,
      categoryId: category.id,
    }));
    const input = {
      discoveryText: discovery.text,
      categories: local.map(({ id, name }) => ({ id, name })),
      tags: tags.map((tag) => tag.name),
    };
    const result = await runTask(deps, categorize, input, user);
    if (!result.ok) return result;
    const categoryId = local.find((c) => c.id === result.value.category_id)?.categoryId ?? "";
    return {
      ok: true,
      promptVersion: result.promptVersion,
      save: async (tx) => {
        await saveCategorization({ db: tx, clock: deps.clock }, user.id, discovery.id, {
          categoryId,
          tags: result.value.tags,
        });
        return undefined;
      },
    };
  },
  async summary(deps, { discovery, user }) {
    const input = { discoveryText: discovery.text, sourceName: discovery.source?.name ?? null };
    const result = await runTask(deps, summarize, input, user);
    if (!result.ok) return result;
    return {
      ok: true,
      promptVersion: result.promptVersion,
      save: async (tx) => {
        await saveSummary({ db: tx }, user.id, discovery.id, result.value.summary);
        return undefined;
      },
    };
  },
};

/**
 * Creates the pending steps of a new Discovery. Meant to run inside the
 * transaction that creates it (Library's `onDiscoveryCreated`).
 */
export async function createSteps(
  db: Database,
  { userId, discoveryId }: { userId: string; discoveryId: string },
  now: Date,
  /** For Discoveries from an extraction run, whose Claims came with them (M1 spec, step 1). */
  { claimsDone = false }: { claimsDone?: boolean } = {}
): Promise<void> {
  await db.insert(processingSteps).values(
    STEP_KINDS.map((kind) => ({
      id: randomUUID(),
      userId,
      discoveryId,
      kind,
      ...(kind === "claims" && claimsDone ? { status: "completed" as const } : {}),
      nextAttemptAt: now,
      createdAt: now,
      updatedAt: now,
    }))
  );
}

/** Queues a job for each pending step of one of the user's Discoveries that is due. */
export async function queueDiscovery(
  {
    db,
    clock,
    queue,
    embeddings,
  }: Pick<ProcessingDependencies, "db" | "clock" | "queue" | "embeddings">,
  userId: string,
  discoveryId: string
): Promise<void> {
  const steps = await db
    .select({ id: processingSteps.id })
    .from(processingSteps)
    .where(
      and(
        eq(processingSteps.userId, userId),
        eq(processingSteps.discoveryId, discoveryId),
        eq(processingSteps.status, "pending"),
        lte(processingSteps.nextAttemptAt, clock.now())
      )
    );
  for (const step of steps) await queue.send(step.id);
  if (embeddings) await queue.send(discoveryId, { kind: "embedding" });
}

/**
 * Runs one step: claims it, calls the AI, and saves the result in the same
 * transaction that completes the step. Returns the delay before an automatic
 * retry when one was scheduled, so the caller can queue it.
 */
export async function runStep(
  deps: ProcessingDependencies,
  stepId: string
): Promise<{ retryInSeconds: number } | null> {
  const { db, clock } = deps;
  const now = clock.now();
  const [step] = await db
    .update(processingSteps)
    .set({ status: "running", updatedAt: now })
    .where(
      and(
        eq(processingSteps.id, stepId),
        eq(processingSteps.status, "pending"),
        lte(processingSteps.nextAttemptAt, new Date(now.getTime() + EARLY_TOLERANCE_MS))
      )
    )
    .returning();
  if (!step) return null; // Already handled, not due yet, or deleted with its Discovery.

  const { userId, discoveryId } = step;
  const [settings, discovery] = await Promise.all([
    getSettings(db, userId),
    getDiscovery({ db }, userId, discoveryId),
  ]);
  if (!settings || !discovery) return null; // Deleted while queued.

  const result = await STEPS[step.kind](deps, { discovery, user: { id: userId, ...settings } });

  if (result.ok) {
    const evaluationIds = await db.transaction(async (tx) => {
      const created = await result.save(tx);
      await tx
        .update(processingSteps)
        .set({
          status: "completed",
          reason: null,
          promptVersion: result.promptVersion,
          updatedAt: clock.now(),
        })
        .where(eq(processingSteps.id, stepId));
      return created ?? [];
    });
    log.info("processing.step_completed", { step: step.kind });
    for (const id of evaluationIds) await deps.queue.send(id, { kind: "evaluation" });
    // The embedding reads the Summary too (P57).
    if (step.kind === "summary" && deps.embeddings)
      await deps.queue.send(step.discoveryId, { kind: "embedding" });
    return null;
  }

  const next = afterFailure(result.reason, step.retries, clock.now());
  await db.update(processingSteps).set(next.set).where(eq(processingSteps.id, stepId));
  log.warn("processing.step_attempt_failed", {
    step: step.kind,
    status: next.set.status,
    reason: result.reason,
    retries: step.retries,
  });
  return next.retryInSeconds === null ? null : { retryInSeconds: next.retryInSeconds };
}

export type RetryFailure = "not_found" | "not_retryable";

/**
 * Resets one failed or skipped step of the user's Discovery to pending and
 * queues it. Other steps are untouched (story 39).
 */
export async function retryStep(
  { db, clock, queue }: Pick<ProcessingDependencies, "db" | "clock" | "queue">,
  userId: string,
  discoveryId: string,
  kind: string
): Promise<{ ok: true } | { ok: false; reason: RetryFailure }> {
  if (kind === EVALUATIONS) {
    const claimIds = await claimIdsOf({ db }, userId, discoveryId);
    if (claimIds.length === 0) return { ok: false, reason: "not_found" };
    const ids = await retryEvaluations({ db, clock }, userId, claimIds);
    for (const id of ids) await queue.send(id, { kind: "evaluation" });
    return ids.length > 0 ? { ok: true } : { ok: false, reason: "not_retryable" };
  }
  const now = clock.now();
  const [reset] = await db
    .update(processingSteps)
    .set({ status: "pending", reason: null, retries: 0, nextAttemptAt: now, updatedAt: now })
    .where(
      and(
        eq(processingSteps.userId, userId),
        eq(processingSteps.discoveryId, discoveryId),
        eq(processingSteps.kind, kind as StepKind),
        inArray(processingSteps.status, ["failed", "skipped"])
      )
    )
    .returning({ id: processingSteps.id });
  if (reset) {
    await queue.send(reset.id);
    return { ok: true };
  }
  const [exists] = await db
    .select({ id: processingSteps.id })
    .from(processingSteps)
    .where(
      and(
        eq(processingSteps.userId, userId),
        eq(processingSteps.discoveryId, discoveryId),
        eq(processingSteps.kind, kind as StepKind)
      )
    );
  return { ok: false, reason: exists ? "not_retryable" : "not_found" };
}

/** The Processing list's line for the Evaluations of a Discovery's Claims. */
export const EVALUATIONS = "evaluations";

export type Step = {
  id: string;
  kind: StepKind | typeof EVALUATIONS;
  status: StepStatus;
  reason: StepReason | null;
};

export type Processing = { status: ProcessingStatus; steps: Step[] };

/** The Discovery's processing status, derived from its steps as the M1 spec describes. */
export function deriveStatus(statuses: readonly StepStatus[]): ProcessingStatus {
  if (statuses.includes("failed")) return "failed";
  if (statuses.includes("running")) return "running";
  if (statuses.includes("pending")) return "pending";
  if (statuses.length > 0 && statuses.every((status) => status === "skipped")) return "skipped";
  return "completed";
}

/**
 * The processing state of one of the user's Discoveries; null if it is not
 * theirs. Its Claims' latest Evaluations appear as one "evaluations" line,
 * after the steps, and count towards the status.
 */
export async function getProcessing(
  { db }: { db: Database },
  userId: string,
  discoveryId: string
): Promise<Processing | null> {
  const rows = await db
    .select({
      id: processingSteps.id,
      kind: processingSteps.kind,
      status: processingSteps.status,
      reason: processingSteps.reason,
    })
    .from(processingSteps)
    .where(and(eq(processingSteps.userId, userId), eq(processingSteps.discoveryId, discoveryId)));
  rows.sort((a, b) => STEP_KINDS.indexOf(a.kind) - STEP_KINDS.indexOf(b.kind));
  if (rows.length === 0) return null;
  const steps: Step[] = rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    status: row.status,
    // A reason is shown for a step that ended without a result, and for one paused by the global cap.
    reason:
      row.status === "failed" ||
      row.status === "skipped" ||
      (row.status === "pending" && row.reason === "global_cap_reached")
        ? (row.reason as StepReason | null)
        : null,
  }));
  const latest = [
    ...(
      await latestEvaluations({ db }, userId, await claimIdsOf({ db }, userId, discoveryId))
    ).values(),
  ];
  if (latest.length > 0) {
    const status = deriveStatus(latest.map((evaluation) => evaluation.status));
    steps.push({
      id: EVALUATIONS,
      kind: EVALUATIONS,
      status,
      reason: latest.find((evaluation) => evaluation.reason !== null)?.reason ?? null,
    });
  }
  return { status: deriveStatus(steps.map((step) => step.status)), steps };
}

/**
 * Recovers steps whose job was lost: running steps not heard from for 15
 * minutes go back to pending, and every pending step due for over a minute is
 * queued again. Run on a schedule by the worker. Returns how many were queued.
 */
export async function sweep({
  db,
  clock,
  queue,
}: Pick<ProcessingDependencies, "db" | "clock" | "queue">): Promise<number> {
  const now = clock.now().getTime();
  const recovered = await db
    .update(processingSteps)
    .set({ status: "pending", nextAttemptAt: new Date(now), updatedAt: new Date(now) })
    .where(
      and(
        eq(processingSteps.status, "running"),
        lt(processingSteps.updatedAt, new Date(now - STUCK_AFTER_MS))
      )
    )
    .returning({ id: processingSteps.id });
  const lost = await db
    .select({ id: processingSteps.id })
    .from(processingSteps)
    .where(
      and(
        eq(processingSteps.status, "pending"),
        lt(processingSteps.nextAttemptAt, new Date(now - LOST_JOB_AFTER_MS))
      )
    )
    .limit(500);
  const due = [...recovered, ...lost];
  for (const step of due) await queue.send(step.id);
  const evaluationIds = await sweepEvaluations({ db, clock });
  for (const id of evaluationIds) await queue.send(id, { kind: "evaluation" });
  const runIds = await sweepExtractions({ db, clock });
  for (const id of runIds) await queue.send(id, { kind: "extraction" });
  const practiceIds = await sweepRiskChecks({ db, clock });
  for (const id of practiceIds) await queue.send(id, { kind: "risk_check" });
  const suggestionIds = await sweepSuggestions({ db, clock });
  for (const id of suggestionIds) await queue.send(id, { kind: "suggestions" });
  if (due.length + evaluationIds.length > 0)
    log.info("processing.sweep_queued", {
      recovered: recovered.length,
      lost: lost.length,
      evaluations: evaluationIds.length,
    });
  return (
    due.length + evaluationIds.length + runIds.length + practiceIds.length + suggestionIds.length
  );
}

/**
 * Resets the latest Evaluation of one of the user's Claims if it failed or was
 * skipped, and queues it. Returns false if there was nothing to retry.
 */
export async function retryClaimEvaluation(
  { db, clock, queue }: Pick<ProcessingDependencies, "db" | "clock" | "queue">,
  userId: string,
  claimId: string
): Promise<boolean> {
  const ids = await retryEvaluations({ db, clock }, userId, [claimId]);
  for (const id of ids) await queue.send(id, { kind: "evaluation" });
  return ids.length > 0;
}

export type EvaluateAgainFailure = "not_found" | "ai_off" | "in_progress";

/**
 * "Evaluate again" (story 53, P23): appends a fresh Evaluation of one of the
 * user's Claims and queues it. It uses quota like any Evaluation. Refused when
 * AI is off, so nothing is queued that would only be skipped.
 */
export async function evaluateAgain(
  { db, clock, queue }: Pick<ProcessingDependencies, "db" | "clock" | "queue">,
  userId: string,
  claimId: string
): Promise<{ ok: true } | { ok: false; reason: EvaluateAgainFailure }> {
  const [claim, settings] = await Promise.all([
    getClaim({ db }, userId, claimId),
    getSettings(db, userId),
  ]);
  if (!claim || !settings) return { ok: false, reason: "not_found" };
  if (!settings.aiEnabled) return { ok: false, reason: "ai_off" };
  const requested = await requestEvaluation({ db, clock }, userId, claimId);
  if (!requested.ok) return requested;
  await queue.send(requested.evaluationId, { kind: "evaluation" });
  return { ok: true };
}

export {
  createExtractionRun,
  getExtraction,
  queueSourceExtraction,
  requestExtraction,
  retryExtraction,
  runExtraction,
  sweepExtractions,
  type Extraction,
  type RequestExtractionFailure,
  type RunKind,
} from "./extraction";
