// Worker process entry point: `npm run worker`. Runs beside the web process (ADR 0003).
import { log } from "../lib/server/log";
import { startWorker } from "./start-worker";

const connectionString = process.env["DATABASE_URL"];
if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}

const boss = await startWorker({ connectionString });

async function shutdown(signal: string) {
  log.info("worker.stopping", { signal });
  await boss.stop({ graceful: true });
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
