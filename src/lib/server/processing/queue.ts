// pg-boss adapter for the processing queue, and the worker's job handlers (ADR 0003).
import type { PgBoss } from "pg-boss";
import { log } from "../log";
import { runStep, sweep, type ProcessingDependencies, type ProcessingQueue } from "./index";

const STEP_QUEUE = "processing-step";
const SWEEP_QUEUE = "processing-sweep";

/** Creates the queues; safe to call from every process at start-up. */
export async function createProcessingQueues(boss: PgBoss): Promise<void> {
  await boss.createQueue(STEP_QUEUE);
  await boss.createQueue(SWEEP_QUEUE);
}

export function bossQueue(boss: PgBoss): ProcessingQueue {
  return {
    async send(stepId, options) {
      const delay = options?.delaySeconds ?? 0;
      await boss.send(STEP_QUEUE, { stepId }, delay > 0 ? { startAfter: delay } : {});
    },
  };
}

/**
 * Registers the job handlers: one job runs one step, and a sweep every two
 * minutes re-queues steps whose job was lost. Steps record their own failures,
 * so a handler only throws on an unexpected error (a bug or a database outage).
 */
export async function registerProcessingWorker(
  boss: PgBoss,
  deps: ProcessingDependencies
): Promise<void> {
  await createProcessingQueues(boss);
  // Up to 4 steps at once: each mostly waits on the model provider.
  await boss.work<{ stepId: string }>(
    STEP_QUEUE,
    { batchSize: 1, localConcurrency: 4 },
    async ([job]) => {
      if (!job) return;
      const retry = await runStep(deps, job.data.stepId);
      if (retry) await deps.queue.send(job.data.stepId, { delaySeconds: retry.retryInSeconds });
    }
  );
  await boss.schedule(SWEEP_QUEUE, "*/2 * * * *");
  await boss.work(SWEEP_QUEUE, async () => {
    await sweep(deps);
  });
  log.info("processing.worker_registered");
}
