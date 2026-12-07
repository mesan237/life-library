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
  nextMonthStart,
  runTask,
  summarize,
  type GatewayDependencies,
  type GatewayFailure,
  type UserContext,
} from "../ai";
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
import { log } from "../log";

export type StepKind = (typeof STEP_KINDS)[number];
export type StepStatus = (typeof STEP_STATUSES)[number];
export type ProcessingStatus = StepStatus;
export { STEP_KINDS };

/** Reason codes a step can store (AI spec §4); later tickets add content and evidence reasons. */
export type StepReason = GatewayFailure;

/** Sends "run this step" jobs. Production: pg-boss (./queue.ts). Tests: a list. */
export type ProcessingQueue = {
  send(stepId: string, options?: { delaySeconds?: number }): Promise<void>;
};

export type ProcessingDependencies = GatewayDependencies & { queue: ProcessingQueue };

/** Waits before automatic retries 1, 2 and 3 of a transient error (AI spec §4). */
export const RETRY_DELAYS_SECONDS = [30, 120, 600] as const;

/** A running step not heard from for this long is assumed lost (worker crash) and run again. */
const STUCK_AFTER_MS = 15 * 60_000;
/** A pending step due this long ago without having run has probably lost its job. */
const LOST_JOB_AFTER_MS = 60_000;
/** How early a job may arrive, relative to the step's next attempt, and still run it. */
const EARLY_TOLERANCE_MS = 5_000;

/** Reasons that are retried automatically; anything else fails or skips at once. */
const TRANSIENT: ReadonlySet<StepReason> = new Set<StepReason>(["provider_error"]);
/** Reasons that skip a step rather than fail it. */
const SKIPPING: ReadonlySet<StepReason> = new Set<StepReason>(["ai_off", "quota_reached"]);

/** What a step produced: a result to save with the step's completion, or a reason it did not. */
type StepOutcome =
  | { ok: true; promptVersion: string | null; save: (tx: Database) => Promise<unknown> }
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
      return { ok: true, promptVersion: null, save: () => Promise.resolve() };
    // The Capture text only: the Note is the user's commentary (AI spec §3.2).
    const result = await runTask(deps, extractClaims, { text: discovery.text }, user);
    if (!result.ok) return result;
    return {
      ok: true,
      promptVersion: result.promptVersion,
      save: (tx) => saveClaims({ db: tx, clock: deps.clock }, user.id, discovery.id, result.value),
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
      save: (tx) =>
        saveCategorization({ db: tx, clock: deps.clock }, user.id, discovery.id, {
          categoryId,
          tags: result.value.tags,
        }),
    };
  },
  async summary(deps, { discovery, user }) {
    const input = { discoveryText: discovery.text, sourceName: discovery.source?.name ?? null };
    const result = await runTask(deps, summarize, input, user);
    if (!result.ok) return result;
    return {
      ok: true,
      promptVersion: result.promptVersion,
      save: (tx) => saveSummary({ db: tx }, user.id, discovery.id, result.value.summary),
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
  now: Date
): Promise<void> {
  await db.insert(processingSteps).values(
    STEP_KINDS.map((kind) => ({
      id: randomUUID(),
      userId,
      discoveryId,
      kind,
      nextAttemptAt: now,
      createdAt: now,
      updatedAt: now,
    }))
  );
}

/** Queues a job for each pending step of one of the user's Discoveries that is due. */
export async function queueDiscovery(
  { db, clock, queue }: Pick<ProcessingDependencies, "db" | "clock" | "queue">,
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
    await db.transaction(async (tx) => {
      await result.save(tx);
      await tx
        .update(processingSteps)
        .set({
          status: "completed",
          reason: null,
          promptVersion: result.promptVersion,
          updatedAt: clock.now(),
        })
        .where(eq(processingSteps.id, stepId));
    });
    log.info("processing.step_completed", { step: step.kind });
    return null;
  }

  const reason = result.reason;

  // The operator's cap is reached: the step waits, and the sweep runs it once
  // the month resets (M1 spec, "Quota and spending"). Nothing is lost.
  if (reason === "global_cap_reached") {
    const later = clock.now();
    await db
      .update(processingSteps)
      .set({ status: "pending", reason, nextAttemptAt: nextMonthStart(later), updatedAt: later })
      .where(eq(processingSteps.id, stepId));
    return null;
  }

  const delay = RETRY_DELAYS_SECONDS[step.retries];
  if (TRANSIENT.has(reason) && delay !== undefined) {
    const later = clock.now();
    await db
      .update(processingSteps)
      .set({
        status: "pending",
        reason,
        retries: step.retries + 1,
        nextAttemptAt: new Date(later.getTime() + delay * 1000),
        updatedAt: later,
      })
      .where(eq(processingSteps.id, stepId));
    log.warn("processing.step_retry_scheduled", {
      step: step.kind,
      reason,
      retry: step.retries + 1,
    });
    return { retryInSeconds: delay };
  }

  const status = SKIPPING.has(reason) ? "skipped" : "failed";
  await db
    .update(processingSteps)
    .set({ status, reason, updatedAt: clock.now() })
    .where(eq(processingSteps.id, stepId));
  log.warn("processing.step_ended", { step: step.kind, status, reason });
  return null;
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

export type Step = { id: string; kind: StepKind; status: StepStatus; reason: StepReason | null };

export type Processing = { status: ProcessingStatus; steps: Step[] };

/** The Discovery's processing status, derived from its steps as the M1 spec describes. */
export function deriveStatus(statuses: readonly StepStatus[]): ProcessingStatus {
  if (statuses.includes("failed")) return "failed";
  if (statuses.includes("running")) return "running";
  if (statuses.includes("pending")) return "pending";
  if (statuses.length > 0 && statuses.every((status) => status === "skipped")) return "skipped";
  return "completed";
}

/** The processing state of one of the user's Discoveries; null if it is not theirs. */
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
  const steps = rows.map((row) => ({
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
  if (due.length > 0)
    log.info("processing.sweep_queued", { recovered: recovered.length, lost: lost.length });
  return due.length;
}
