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
 * Connects to `postgres://…`, or to a PGlite database stored in a local folder
 * with `pglite:<folder>` (local development without a Postgres server; the
 * migrations are applied on connect). The worker cannot share a PGlite folder
 * with the web process, so `pglite:` is for the web app only. PGlite is loaded
 * lazily because it is a development dependency, absent in production.
 */
export async function connectDatabase(url: string): Promise<{
  db: Database;
  close: () => Promise<void>;
  /** The PGlite client, for pg-boss to share; absent with real Postgres. */
  pglite?: PGlite;
}> {
  if (url.startsWith("pglite:")) {
    const [{ PGlite }, { unaccent }, { drizzle: drizzlePglite }, { migrate: migratePglite }] =
      await Promise.all([
        import("@electric-sql/pglite"),
        import("@electric-sql/pglite/contrib/unaccent"),
        import("drizzle-orm/pglite"),
        import("drizzle-orm/pglite/migrator"),
      ]);
    const folder = url.slice("pglite:".length);
    mkdirSync(folder, { recursive: true });
    const client = new PGlite(folder, { extensions: { unaccent } });
    const db = drizzlePglite(client, { schema, casing: "snake_case" });
    await migratePglite(db, { migrationsFolder: MIGRATIONS_FOLDER });
    return { db, close: () => client.close(), pglite: client };
  }
  const client = postgres(url);
  return {
    db: drizzlePostgres(client, { schema, casing: "snake_case" }),
    close: () => client.end(),
  };
}
