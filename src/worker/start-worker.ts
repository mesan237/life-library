import { PgBoss, type ConstructorOptions } from "pg-boss";
import { log } from "../lib/server/log";

/**
 * Starts pg-boss for the worker process. Job handlers are registered here by
 * later tickets (processing steps, extraction runs, the deletion purge).
 */
export async function startWorker(options: ConstructorOptions): Promise<PgBoss> {
  const boss = new PgBoss(options);
  boss.on("error", (error) => {
    log.error("worker.pg_boss_error", { category: error.name });
  });
  await boss.start();
  log.info("worker.started");
  return boss;
}
