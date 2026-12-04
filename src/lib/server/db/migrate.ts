// Applies the SQL migrations in ./drizzle to DATABASE_URL. Run with `npm run db:migrate`.
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { createDatabase } from "./index";

const connectionString = process.env["DATABASE_URL"];
if (!connectionString) {
  throw new Error("DATABASE_URL is not set");
}

const { db, close } = createDatabase(connectionString);
await migrate(db, { migrationsFolder: "drizzle" });
await close();
