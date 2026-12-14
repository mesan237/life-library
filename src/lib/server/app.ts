// The web process's single database connection, auth instance and processing
// queue, built from the environment.
import { getRequestEvent } from "$app/server";
import {
  AI_GLOBAL_MONTHLY_CAP_USD,
  AI_MODEL,
  AI_USER_MONTHLY_BUDGET_USD,
  ANTHROPIC_API_KEY,
  BETTER_AUTH_SECRET,
  BETTER_AUTH_URL,
  DATABASE_URL,
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  GOOGLE_GENERATIVE_AI_API_KEY,
  MAIL_FROM,
  NCBI_API_KEY,
  OPENALEX_API_KEY,
  RESEND_API_KEY,
  TEST_CLOCK,
  VAPID_PRIVATE_KEY,
  VAPID_PUBLIC_KEY,
  VAPID_SUBJECT,
  EMBEDDINGS,
  EMBEDDINGS_MODEL_DIR,
  EMBEDDINGS_SECRET,
  EMBEDDINGS_URL,
} from "$app/env/private";
import { redirect } from "@sveltejs/kit";
import { sveltekitCookies } from "better-auth/svelte-kit";
import { fromPglite, PgBoss } from "pg-boss";
import { createAuth, type Auth, type CurrentUser } from "./account";
import { createModelProvider, parseAiLimits, parseModelConfig, type AiLimits } from "./ai";
import { systemClock, type Clock } from "./clock";
import { CONNECTION_LIMITS, connectDatabase, type Database } from "./db";
import { createEvidenceSearch } from "./evaluation";
import { createHttpFetcher } from "./fetcher";
import type { LibraryDependencies } from "./library";
import { log } from "./log";
import { createResendMailer, logOnlyMailer, type Mailer } from "./mailer";
import { createWebPushSender, parsePushConfig } from "./notifications";
import {
  createLocalEmbedder,
  createWordEmbedder,
  localQueryEmbedder,
  parseEmbeddingsSetting,
  remoteQueryEmbedder,
  type QueryEmbedder,
} from "./retrieval";
import { createExtractionRun, createSteps, type ProcessingQueue } from "./processing";
import { bossQueue, createProcessingQueues, registerProcessingWorker } from "./processing/queue";

type App = {
  db: Database;
  auth: Auth;
  clock: Clock;
  /**
   * The clock for one user's Practices: `clock`, moved forward when an
   * end-to-end test asked for it (TEST_CLOCK=1 only).
   */
  clockFor: (userId: string) => Clock;
  queue: ProcessingQueue;
  limits: AiLimits;
  /** Resend when RESEND_API_KEY and MAIL_FROM are set; otherwise emails are only logged. */
  mailer: Mailer;
  /** Whether "Continue with Google" is offered (GOOGLE_CLIENT_ID and _SECRET set). */
  googleEnabled: boolean;
  /** Search by meaning is on (P56): new Discoveries queue an embedding job. */
  embeddings: boolean;
  /** Embeds a search's words, or null when search by meaning is off (words only). */
  embedQuery: QueryEmbedder | null;
  /** The VAPID public key browsers subscribe with; null when reminders aren't set up. */
  vapidPublicKey: string | null;
  /** Library dependencies wired so each new Discovery gets its processing steps. */
  library: LibraryDependencies;
};

let app: Promise<App> | undefined;

const embeddingsSetting = parseEmbeddingsSetting(EMBEDDINGS);

const pushConfig = parsePushConfig({
  publicKey: VAPID_PUBLIC_KEY,
  privateKey: VAPID_PRIVATE_KEY,
  subject: VAPID_SUBJECT,
});

/** Whether /api/test/clock is available: only for the end-to-end tests. */
export const testClockEnabled = TEST_CLOCK === "1";

/** Days each user's clock is moved forward by, set through /api/test/clock. */
const shiftedDays = new Map<string, number>();

/** Moves one user's clock forward by `days` from now (end-to-end tests only). */
export function shiftClock(userId: string, days: number): void {
  if (!testClockEnabled) throw new Error("TEST_CLOCK is not set");
  shiftedDays.set(userId, days);
}

function shiftedClock(clock: Clock, userId: string): Clock {
  const days = testClockEnabled ? shiftedDays.get(userId) : undefined;
  if (!days) return clock;
  return { now: () => new Date(clock.now().getTime() + days * 86_400_000) };
}

/**
 * With real Postgres, the web process only sends jobs; the worker process runs
 * them. A PGlite folder cannot be shared between processes, so with PGlite
 * (local development) the web process runs the worker too.
 */
async function startQueue(
  db: Database,
  clock: Clock,
  limits: AiLimits,
  pglite: Parameters<typeof fromPglite>[0] | undefined
): Promise<{ queue: ProcessingQueue; embedQuery: QueryEmbedder | null }> {
  const boss = pglite
    ? new PgBoss({ db: fromPglite(pglite) })
    : new PgBoss({
        connectionString: DATABASE_URL,
        max: CONNECTION_LIMITS.web.queue,
        supervise: false,
        schedule: false,
      });
  boss.on("error", (error) => {
    log.error("web.pg_boss_error", { category: error.name });
  });
  try {
    await boss.start();
  } catch (error) {
    // Release pg-boss's connections before the start is retried (getApp).
    await boss.stop({ graceful: false }).catch(() => undefined);
    throw error;
  }
  const queue = bossQueue(boss);
  if (pglite) {
    const models = parseModelConfig(AI_MODEL);
    const provider = createModelProvider(
      models,
      { googleApiKey: GOOGLE_GENERATIVE_AI_API_KEY, anthropicApiKey: ANTHROPIC_API_KEY },
      { allowFake: true }
    );
    const search = createEvidenceSearch({
      openAlexApiKey: OPENALEX_API_KEY,
      ncbiApiKey: NCBI_API_KEY,
    });
    const fetcher = createHttpFetcher();
    // With PGlite the web process is also the worker, so it holds the model.
    const embedder =
      embeddingsSetting === "on"
        ? await createLocalEmbedder(EMBEDDINGS_MODEL_DIR ?? "models")
        : embeddingsSetting === "fake"
          ? createWordEmbedder()
          : undefined;
    await registerProcessingWorker(boss, {
      db,
      clock,
      queue,
      provider,
      models,
      limits,
      search,
      fetcher,
      push: pushConfig ? createWebPushSender(pushConfig) : undefined,
      embeddings: embeddingsSetting !== "off",
      embedder,
    });
    return { queue, embedQuery: embedder ? localQueryEmbedder(embedder) : null };
  }
  await createProcessingQueues(boss);
  return { queue, embedQuery: remoteEmbedQuery() };
}

/**
 * With real Postgres, the worker holds the model and the web app asks it for a
 * search's embedding over Fly's private network (P56, spec decision 4).
 */
function remoteEmbedQuery(): QueryEmbedder | null {
  if (embeddingsSetting === "off") return null;
  const appName = process.env["FLY_APP_NAME"];
  const url =
    EMBEDDINGS_URL ??
    (appName ? `http://worker.process.${appName}.internal:8081` : "http://127.0.0.1:8081");
  if (!EMBEDDINGS_SECRET) {
    log.warn("retrieval.embeddings_secret_missing");
    return null;
  }
  return remoteQueryEmbedder({ url, secret: EMBEDDINGS_SECRET });
}

export function getApp(): Promise<App> {
  if (app) return app;
  let closeDatabase: (() => Promise<void>) | undefined;
  app = (async () => {
    const { db, close, pglite } = await connectDatabase(DATABASE_URL, {
      maxConnections: CONNECTION_LIMITS.web.db,
    });
    closeDatabase = close;
    const clock = systemClock;
    const mailer =
      RESEND_API_KEY && MAIL_FROM
        ? createResendMailer({ apiKey: RESEND_API_KEY, from: MAIL_FROM })
        : logOnlyMailer;
    const google =
      GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET
        ? { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET }
        : undefined;
    const auth = createAuth({
      db,
      secret: BETTER_AUTH_SECRET,
      baseURL: BETTER_AUTH_URL,
      plugins: [sveltekitCookies(getRequestEvent)],
      mailer,
      google,
    });
    const limits = parseAiLimits({
      userMonthlyBudgetUsd: AI_USER_MONTHLY_BUDGET_USD,
      globalMonthlyCapUsd: AI_GLOBAL_MONTHLY_CAP_USD,
    });
    const { queue, embedQuery } = await startQueue(db, clock, limits, pglite);
    const library: LibraryDependencies = {
      db,
      clock,
      onDiscoveryCreated: (tx, created) => createSteps(tx, created, clock.now()),
      onUrlCaptured: async (tx, created) => {
        await createExtractionRun(tx, created, clock.now());
      },
    };
    return {
      db,
      auth,
      clock,
      clockFor: (userId: string) => shiftedClock(clock, userId),
      queue,
      limits,
      library,
      mailer,
      googleEnabled: google !== undefined,
      embeddings: embeddingsSetting !== "off",
      embedQuery,
      vapidPublicKey: pushConfig?.publicKey ?? null,
    };
  })().catch(async (error: unknown) => {
    // Forget a failed start (say, the database was still waking up) so the next
    // request tries again, instead of every request failing until a restart.
    // Close the connections it opened first, so retries can't use them all up.
    await closeDatabase?.().catch(() => undefined);
    app = undefined;
    log.error("web.start_failed", { category: error instanceof Error ? error.name : "unknown" });
    throw error;
  });
  return app;
}

/**
 * The signed-in user, or a redirect to sign-in. Call it in every load and action
 * that touches user data: page loads run alongside their layout's load, so the
 * (app) layout's redirect does not protect them.
 */
export function requireUser(locals: App.Locals): CurrentUser {
  if (!locals.user) redirect(303, "/sign-in");
  // While the account is scheduled for deletion, only the deletion page is open (ticket 22).
  if (locals.user.deletionScheduledFor) redirect(303, "/deletion");
  return locals.user;
}
