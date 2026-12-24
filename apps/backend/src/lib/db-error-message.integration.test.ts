/**
 * The constraint names in `db-error-message.ts` are the ones a migrated
 * database has. A renamed constraint would otherwise lose its sentence with
 * nothing to notice it.
 *
 * Opt-in via TEST_DATABASE_URL, pointed at a disposable, migrated database.
 */
import { Client } from "pg";
import { describe, expect, it } from "vitest";

import { CONSTRAINTS } from "./db-error-message";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

describe.skipIf(!TEST_DATABASE_URL)("known constraints (real Postgres)", () => {
  it("all exist", async () => {
    const client = new Client({ connectionString: TEST_DATABASE_URL });
    await client.connect();
    try {
      const names = Object.keys(CONSTRAINTS);
      // A unique rule can be a bare index, which reports its own name.
      const { rows } = await client.query(
        `SELECT conname AS name FROM pg_constraint WHERE conname = ANY($1)
         UNION
         SELECT indexname::name FROM pg_indexes WHERE indexname = ANY($1)`,
        [names],
      );
      expect(rows.map((row) => row.name).sort()).toEqual(names.sort());
    } finally {
      await client.end();
    }
  });
});
