import { fromPglite, type PgBoss } from "pg-boss";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../lib/server/testing/test-db";
import { startWorker } from "./start-worker";

describe("worker", () => {
  let database: TestDatabase;
  let boss: PgBoss;

  beforeAll(async () => {
    database = await createTestDatabase();
    boss = await startWorker({ db: fromPglite(database.client) });
  });

  afterAll(async () => {
    await boss.stop({ graceful: false });
    await database.close();
  });

  it("starts pg-boss and can queue and fetch a job", async () => {
    await boss.createQueue("smoke");
    const id = await boss.send("smoke", { hello: "world" });

    const jobs = await boss.fetch<{ hello: string }>("smoke");

    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.id).toBe(id);
    expect(jobs[0]?.data).toEqual({ hello: "world" });
  });
});
