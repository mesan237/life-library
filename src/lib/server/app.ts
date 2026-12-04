// The web process's single database connection, auth instance and processing
// queue, built from the environment.
import { getRequestEvent } from "$app/server";
import {
  AI_MODEL,
  ANTHROPIC_API_KEY,
  BETTER_AUTH_SECRET,
  BETTER_AUTH_URL,
  DATABASE_URL,
  GOOGLE_GENERATIVE_AI_API_KEY,
} from "$app/env/private";
import { redirect } from "@sveltejs/kit";
import { sveltekitCookies } from "better-auth/svelte-kit";
import { fromPglite, PgBoss } from "pg-boss";
import { createAuth, type Auth, type CurrentUser } from "./account";
import { createModelProvider, parseModelConfig } from "./ai";
import { systemClock, type Clock } from "./clock";
import { connectDatabase, type Database } from "./db";
import type { LibraryDependencies } from "./library";
import { log } from "./log";
import { createSteps, type ProcessingQueue } from "./processing";
import { bossQueue, createProcessingQueues, registerProcessingWorker } from "./processing/queue";

type App = {
  db: Database;
  auth: Auth;
  clock: Clock;
  queue: ProcessingQueue;
  /** Library dependencies wired so each new Discovery gets its processing steps. */
  library: LibraryDependencies;
};

let app: Promise<App> | undefined;

/**
 * With real Postgres, the web process only sends jobs; the worker process runs
 * them. A PGlite folder cannot be shared between processes, so with PGlite
 * (local development) the web process runs the worker too.
 */
async function startQueue(
  db: Database,
  clock: Clock,
  pglite: Parameters<typeof fromPglite>[0] | undefined
) {
  const boss = pglite
    ? new PgBoss({ db: fromPglite(pglite) })
    : new PgBoss({ connectionString: DATABASE_URL, supervise: false, schedule: false });
  boss.on("error", (error) => {
    log.error("web.pg_boss_error", { category: error.name });
  });
  await boss.start();
  const queue = bossQueue(boss);
  if (pglite) {
    const models = parseModelConfig(AI_MODEL);
    const provider = createModelProvider(
      models,
      { googleApiKey: GOOGLE_GENERATIVE_AI_API_KEY, anthropicApiKey: ANTHROPIC_API_KEY },
      { allowFake: true }
    );
    await registerProcessingWorker(boss, { db, clock, queue, provider, models });
  } else {
    await createProcessingQueues(boss);
  }
  return queue;
}

export function getApp(): Promise<App> {
  app ??= (async () => {
    const { db, pglite } = await connectDatabase(DATABASE_URL);
    const clock = systemClock;
    const auth = createAuth({
      db,
      secret: BETTER_AUTH_SECRET,
      baseURL: BETTER_AUTH_URL,
      plugins: [sveltekitCookies(getRequestEvent)],
    });
    const queue = await startQueue(db, clock, pglite);
    const library: LibraryDependencies = {
      db,
      clock,
      onDiscoveryCreated: (tx, created) => createSteps(tx, created, clock.now()),
    };
    return { db, auth, clock, queue, library };
  })();
  return app;
}

/**
 * The signed-in user, or a redirect to sign-in. Call it in every load and action
 * that touches user data: page loads run alongside their layout's load, so the
 * (app) layout's redirect does not protect them.
 */
export function requireUser(locals: App.Locals): CurrentUser {
  if (!locals.user) redirect(303, "/sign-in");
  return locals.user;
}
