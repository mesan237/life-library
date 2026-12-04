import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "../db/schema";

/**
 * A fresh in-memory Postgres (PGlite) with the real migrations applied.
 * Create one per test file, in `beforeAll`, and close it in `afterAll`.
 */
export async function createTestDatabase() {
  const client = new PGlite({ extensions: { unaccent } });
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  return { db, client, close: () => client.close() };
}

export type TestDatabase = Awaited<ReturnType<typeof createTestDatabase>>;
