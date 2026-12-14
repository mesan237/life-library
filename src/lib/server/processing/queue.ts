// pg-boss adapter for the processing queue, and the worker's job handlers (ADR 0003).
import type { PgBoss } from "pg-boss";
import { pruneAuthAttempts, purgeDueAccounts } from "../account";
import { log } from "../log";
import { sendDueReminders, type PushSender } from "../notifications";
import { runRiskCheck, runSuggestions } from "../practice";
import {
  embedDiscovery,
  localQueryEmbedder,
  runQuestion,
  sweepEmbeddings,
  sweepQuestions,
  type Embedder,
} from "../retrieval";
import {
  runEvaluation,
  runExtraction,
  runStep,
  sweep,
  type ProcessingDependencies,
  type ProcessingQueue,
} from "./index";

/** A job runs one processing step, one Evaluation, one extraction run or one Practice risk check. */
type Job =
  | { stepId: string }
  | { evaluationId: string }
  | { runId: string }
  | { practiceId: string }
  | { suggestionSetId: string }
  | { embeddingDiscoveryId: string }
  | { questionId: string };

const STEP_QUEUE = "processing-step";
/**
 * Jobs are fetched highest priority first. Evaluations search research databases
 * and can be slow, so the rest of the work goes ahead of them:
 * - urgent (10): short work someone is watching (a Practice's risk check,
 *   suggestions, an Ask My Library question);
 * - processing (5): a new Discovery's steps, its embedding, and a URL's extraction run;
 * - Evaluations (0).
 * A worker slot of its own takes urgent, then processing jobs, never Evaluations,
 * so short work never waits for a slow research search to finish.
 */
const URGENT_PRIORITY = 10;
const PROCESSING_PRIORITY = 5;

type JobKind = NonNullable<Parameters<ProcessingQueue["send"]>[1]>["kind"];

/** The pg-boss priority of a job of this kind (see above). */
export function priorityOf(kind: JobKind): number {
  if (kind === "risk_check" || kind === "suggestions" || kind === "question")
    return URGENT_PRIORITY;
  if (kind === "evaluation") return 0;
  return PROCESSING_PRIORITY;
}
const SWEEP_QUEUE = "processing-sweep";
/** The daily reminders, checked every 15 minutes (M2 ticket 08). */
const REMINDER_QUEUE = "practice-reminders";

/** Creates the queues; safe to call from every process at start-up. */
export async function createProcessingQueues(boss: PgBoss): Promise<void> {
  await boss.createQueue(STEP_QUEUE);
  await boss.createQueue(SWEEP_QUEUE);
  await boss.createQueue(REMINDER_QUEUE);
}

export function bossQueue(boss: PgBoss): ProcessingQueue {
  return {
    async send(id, options) {
      const delay = options?.delaySeconds ?? 0;
      const data: Job =
        options?.kind === "evaluation"
          ? { evaluationId: id }
          : options?.kind === "extraction"
            ? { runId: id }
            : options?.kind === "risk_check"
              ? { practiceId: id }
              : options?.kind === "suggestions"
                ? { suggestionSetId: id }
                : options?.kind === "embedding"
                  ? { embeddingDiscoveryId: id }
                  : options?.kind === "question"
                    ? { questionId: id }
                    : { stepId: id };
      await boss.send(STEP_QUEUE, data, {
        ...(delay > 0 ? { startAfter: delay } : {}),
        priority: priorityOf(options?.kind),
      });
    },
  };
}

/**
 * Registers the job handlers: one job runs one step, Evaluation or extraction
 * run, and a sweep every two minutes re-queues work whose job was lost. Work
 * records its own failures, so a handler only throws on an unexpected error
 * (a bug or a database outage).
 */
export async function registerProcessingWorker(
  boss: PgBoss,
  deps: ProcessingDependencies & {
    /** Sends the daily reminders; without it (no VAPID keys) none are sent. */
    push?: PushSender | undefined;
    /** Computes embeddings (M3, P56); without it (EMBEDDINGS=off) none are made. */
    embedder?: Embedder | undefined;
  }
): Promise<void> {
  await createProcessingQueues(boss);
  // Up to 4 jobs at once: each mostly waits on the model provider or a website.
  // Jobs are fetched in priority order, so urgent ones are taken first.
  await boss.work<Job>(STEP_QUEUE, { batchSize: 1, localConcurrency: 4 }, handle);
  // Plus one slot that never takes an Evaluation: urgent jobs first, then processing
  // (steps, embeddings, extraction), so they never wait for slow research searches.
  await boss.work<Job>(
    STEP_QUEUE,
    { batchSize: 1, localConcurrency: 1, minPriority: PROCESSING_PRIORITY },
    handle
  );

  async function handle([job]: Array<{ data: Job }>): Promise<void> {
    if (!job) return;
    if ("runId" in job.data) {
      const id = job.data.runId;
      const retry = await runExtraction(deps, id);
      if (retry)
        await deps.queue.send(id, { delaySeconds: retry.retryInSeconds, kind: "extraction" });
      return;
    }
    if ("practiceId" in job.data) {
      const id = job.data.practiceId;
      const retry = await runRiskCheck(deps, id);
      if (retry)
        await deps.queue.send(id, { delaySeconds: retry.retryInSeconds, kind: "risk_check" });
      return;
    }
    if ("questionId" in job.data) {
      const id = job.data.questionId;
      const embedQuery = deps.embedder ? localQueryEmbedder(deps.embedder) : null;
      const retry = await runQuestion({ ...deps, embedQuery }, id);
      if (retry)
        await deps.queue.send(id, { delaySeconds: retry.retryInSeconds, kind: "question" });
      return;
    }
    if ("embeddingDiscoveryId" in job.data) {
      const { embedder } = deps;
      if (embedder) await embedDiscovery({ ...deps, embedder }, job.data.embeddingDiscoveryId);
      return;
    }
    if ("suggestionSetId" in job.data) {
      const id = job.data.suggestionSetId;
      const retry = await runSuggestions(deps, id);
      if (retry)
        await deps.queue.send(id, { delaySeconds: retry.retryInSeconds, kind: "suggestions" });
      return;
    }
    if ("evaluationId" in job.data) {
      const id = job.data.evaluationId;
      const retry = await runEvaluation(deps, id);
      if (retry)
        await deps.queue.send(id, { delaySeconds: retry.retryInSeconds, kind: "evaluation" });
      return;
    }
    const retry = await runStep(deps, job.data.stepId);
    if (retry) await deps.queue.send(job.data.stepId, { delaySeconds: retry.retryInSeconds });
  }
  await boss.schedule(SWEEP_QUEUE, "*/2 * * * *");
  await boss.work(SWEEP_QUEUE, async () => {
    await sweep(deps);
    // Embeddings missing or stale, a page of the library at a time (M3, P62).
    const { embedder } = deps;
    if (embedder) await sweepEmbeddings({ ...deps, embedder });
    // Ask My Library questions whose job was lost (M3).
    for (const id of await sweepQuestions(deps)) await deps.queue.send(id, { kind: "question" });
    // Accounts whose 14-day deletion grace period is over (ticket 22).
    await purgeDueAccounts(deps);
    // Sign-in and reset attempts older than a day (ticket 03).
    await pruneAuthAttempts(deps);
  });
  const { push } = deps;
  if (push) {
    await boss.schedule(REMINDER_QUEUE, "*/15 * * * *");
    await boss.work(REMINDER_QUEUE, async () => {
      await sendDueReminders({ db: deps.db, clock: deps.clock, push });
    });
  } else {
    await boss.unschedule(REMINDER_QUEUE);
    log.info("reminder.disabled");
  }
  log.info("processing.worker_registered");
}
