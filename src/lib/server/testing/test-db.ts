import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { vector } from "@electric-sql/pglite-pgvector";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { MIGRATIONS_FOLDER, type Database } from "../db";
import * as schema from "../db/schema";

/**
 * A fresh in-memory Postgres (PGlite) with the real migrations applied.
 * Create one per test file, in `beforeAll`, and close it in `afterAll`.
 */
export async function createTestDatabase() {
  const client = new PGlite({ extensions: { unaccent, vector } });
  const pgliteDb = drizzle(client, { schema, casing: "snake_case" });
  await migrate(pgliteDb, { migrationsFolder: MIGRATIONS_FOLDER });
  const db: Database = pgliteDb;
  return { db, client, close: () => client.close() };
}

export type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;
