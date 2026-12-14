// Worker process entry point: `npm run worker`. Runs beside the web process (ADR 0003).
import { createModelProvider, parseAiLimits, parseModelConfig } from "../lib/server/ai";
import { systemClock } from "../lib/server/clock";
import { CONNECTION_LIMITS, connectDatabase } from "../lib/server/db";
import { createEvidenceSearch } from "../lib/server/evaluation";
import { createHttpFetcher } from "../lib/server/fetcher";
import { log } from "../lib/server/log";
import { createWebPushSender, parsePushConfig } from "../lib/server/notifications";
import {
  createLocalEmbedder,
  createWordEmbedder,
  parseEmbeddingsSetting,
  startEmbeddingEndpoint,
} from "../lib/server/retrieval";
import { bossQueue, registerProcessingWorker } from "../lib/server/processing/queue";
import { startWorker } from "./start-worker";

// Node's default prints the whole error, and a failed query's message carries its
// parameters, which can be a user's text: log only the error's class (ticket 23).
function exitOnUnexpected(event: string) {
  return (error: unknown) => {
    log.error(event, { category: error instanceof Error ? error.name : "unknown" });
    process.exit(1);
  };
}
process.on("uncaughtException", exitOnUnexpected("worker.uncaught_exception"));
process.on("unhandledRejection", exitOnUnexpected("worker.unhandled_rejection"));

const connectionString = process.env["DATABASE_URL"];
if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}
if (connectionString.startsWith("pglite:")) {
  throw new Error("The worker needs Postgres. With PGlite, the web app runs the worker itself.");
}

const models = parseModelConfig(process.env["AI_MODEL"]);
const provider = createModelProvider(
  models,
  {
    googleApiKey: process.env["GOOGLE_GENERATIVE_AI_API_KEY"],
    anthropicApiKey: process.env["ANTHROPIC_API_KEY"],
  },
  { allowFake: false }
);

const limits = parseAiLimits({
  userMonthlyBudgetUsd: process.env["AI_USER_MONTHLY_BUDGET_USD"],
  globalMonthlyCapUsd: process.env["AI_GLOBAL_MONTHLY_CAP_USD"],
});

const pushConfig = parsePushConfig({
  publicKey: process.env["VAPID_PUBLIC_KEY"],
  privateKey: process.env["VAPID_PRIVATE_KEY"],
  subject: process.env["VAPID_SUBJECT"],
});

// Search by meaning (M3, P56): the model loads once, about 500 MB of memory.
const embeddingsSetting = parseEmbeddingsSetting(process.env["EMBEDDINGS"]);
const embedder =
  embeddingsSetting === "on"
    ? await createLocalEmbedder(process.env["EMBEDDINGS_MODEL_DIR"] ?? "models")
    : embeddingsSetting === "fake"
      ? createWordEmbedder()
      : undefined;
log.info("retrieval.embeddings", { setting: embeddingsSetting });

// The web app asks for a search's embedding here, over Fly's private network only (P56).
const embeddingsSecret = process.env["EMBEDDINGS_SECRET"];
if (embedder && embeddingsSecret)
  await startEmbeddingEndpoint({
    embedder,
    secret: embeddingsSecret,
    host: process.env["FLY_APP_NAME"] ? "fly-local-6pn" : "127.0.0.1",
    port: Number(process.env["EMBEDDINGS_PORT"] ?? "8081"),
  });
else if (embedder) log.warn("retrieval.embeddings_secret_missing");

const { db, close } = await connectDatabase(connectionString, {
  maxConnections: CONNECTION_LIMITS.worker.db,
});
const boss = await startWorker({ connectionString, max: CONNECTION_LIMITS.worker.queue });
await registerProcessingWorker(boss, {
  db,
  clock: systemClock,
  provider,
  models,
  limits,
  search: createEvidenceSearch({
    openAlexApiKey: process.env["OPENALEX_API_KEY"],
    ncbiApiKey: process.env["NCBI_API_KEY"],
  }),
  fetcher: createHttpFetcher(),
  queue: bossQueue(boss),
  push: pushConfig ? createWebPushSender(pushConfig) : undefined,
  embeddings: embeddingsSetting !== "off",
  embedder,
});

async function shutdown(signal: string) {
  log.info("worker.stopping", { signal });
  await boss.stop({ graceful: true });
  await close();
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
