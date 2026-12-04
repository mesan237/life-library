import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "./test-db";

describe("test database", () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await createTestDatabase();
  });

  afterAll(async () => {
    await database.close();
  });

  it("applies the real migrations", async () => {
    const result = await database.client.query<{ extname: string }>(
      "select extname from pg_extension where extname = 'unaccent'"
    );
    expect(result.rows).toEqual([{ extname: "unaccent" }]);
  });

  it("supports accent-insensitive French full-text search (needed by ticket 18)", async () => {
    await database.client.exec(`
      create text search configuration test_fr (copy = french);
      alter text search configuration test_fr
        alter mapping for hword, hword_part, word with unaccent, french_stem;
    `);
    const result = await database.client.query<{ match: boolean }>(
      "select to_tsvector('test_fr', 'Un événement important') @@ to_tsquery('test_fr', 'evenement') as match"
    );
    expect(result.rows[0]?.match).toBe(true);
  });
});
