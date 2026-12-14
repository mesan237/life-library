import { mkdirSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzlePostgres } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

/** The database every module receives: real Postgres in production, PGlite in tests and local development. */
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

export const MIGRATIONS_FOLDER = "drizzle";

/**
 * Most connections each process may open. Fly's Developer Postgres plan allows
 * 20 client connections in all (ticket 23): web 4 + 2 (pg-boss), worker 4 + 3,
 * and 1 each for the release migration, the nightly backup and an operator
 * script, which leaves 4 spare.
 */
export const CONNECTION_LIMITS = {
  web: { db: 4, queue: 2 },
  worker: { db: 4, queue: 3 },
  script: { db: 1 },
} as const;

/**
 * Connects to `postgres://…`, or to a PGlite database stored in a local folder
 * with `pglite:<folder>` (local development without a Postgres server; the
 * migrations are applied on connect). The worker cannot share a PGlite folder
 * with the web process, so `pglite:` is for the web app only. PGlite is loaded
 * lazily because it is a development dependency, absent in production.
 */
export async function connectDatabase(
  url: string,
  options: { maxConnections?: number } = {}
): Promise<{
  db: Database;
  close: () => Promise<void>;
  /** The PGlite client, for pg-boss to share; absent with real Postgres. */
  pglite?: PGlite;
}> {
  if (url.startsWith("pglite:")) {
    const [
      { PGlite },
      { unaccent },
      { vector },
      { drizzle: drizzlePglite },
      { migrate: migratePglite },
    ] = await Promise.all([
      import("@electric-sql/pglite"),
      import("@electric-sql/pglite/contrib/unaccent"),
      import("@electric-sql/pglite-pgvector"),
      import("drizzle-orm/pglite"),
      import("drizzle-orm/pglite/migrator"),
    ]);
    const folder = url.slice("pglite:".length);
    mkdirSync(folder, { recursive: true });
    const client = new PGlite(folder, { extensions: { unaccent, vector } });
    const db = drizzlePglite(client, { schema, casing: "snake_case" });
    await migratePglite(db, { migrationsFolder: MIGRATIONS_FOLDER });
    return { db, close: () => client.close(), pglite: client };
  }
  const client = postgres(url, { max: options.maxConnections ?? 10 });
  return {
    db: drizzlePostgres(client, { schema, casing: "snake_case" }),
    close: () => client.end(),
  };
}
