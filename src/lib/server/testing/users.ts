import { randomUUID } from "node:crypto";
import type { Database } from "../db";
import { users } from "../db/schema";

/** Inserts a user directly, for tests of modules other than Account. Returns the user id. */
export async function createTestUser(db: Database): Promise<string> {
  const id = randomUUID();
  await db.insert(users).values({
    id,
    name: "",
    email: `${id}@example.com`,
    disclosureAcceptedAt: new Date(),
  });
  return id;
}
