// Applies the SQL migrations in ./drizzle to DATABASE_URL. Run with `npm run db:migrate`.
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { MIGRATIONS_FOLDER } from "./index";

const connectionString = process.env["DATABASE_URL"];
if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}
if (connectionString.startsWith("pglite:")) {
  throw new Error("pglite: databases are migrated automatically when the app connects");
}

const client = postgres(connectionString);
await migrate(drizzle(client), { migrationsFolder: MIGRATIONS_FOLDER });
await client.end();
