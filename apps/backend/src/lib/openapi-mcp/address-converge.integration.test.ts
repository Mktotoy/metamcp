/**
 * A server built from an OpenAPI document before the gateway had one port
 * keeps answering: its stored address moves, and no other server's does.
 *
 * Opt-in via TEST_DATABASE_URL, pointed at a disposable, migrated database.
 */
import { inArray } from "drizzle-orm";
import { afterAll, describe, expect, it, vi } from "vitest";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

describe.skipIf(!TEST_DATABASE_URL)("OpenAPI addresses (real Postgres)", () => {
  const names = ["converge-openapi", "converge-other"];
  afterAll(async () => {
    vi.unstubAllEnvs();
    const { db, pool } = await import("@/db");
    const { mcpServersTable } = await import("@/db/schema");
    await db
      .delete(mcpServersTable)
      .where(inArray(mcpServersTable.name, names));
    await pool.end();
  });

  it("moves the former default address and nothing else", async () => {
    vi.stubEnv("DATABASE_URL", TEST_DATABASE_URL);
    const { db } = await import("@/db");
    const { mcpServersTable } = await import("@/db/schema");
    const { convergeOpenApiAddresses } = await import("./address-converge");
    const urls = [
      "http://127.0.0.2:12009/openapi-mcp/abc-123/mcp",
      "http://backend.example.test:12009/openapi-mcp/abc/mcp",
    ];
    await db.insert(mcpServersTable).values(
      names.map((name, i) => ({
        name,
        type: "STREAMABLE_HTTP" as const,
        url: urls[i],
      })),
    );

    await convergeOpenApiAddresses();
    await convergeOpenApiAddresses();

    const rows = await db
      .select({ name: mcpServersTable.name, url: mcpServersTable.url })
      .from(mcpServersTable)
      .where(inArray(mcpServersTable.name, names));
    expect(Object.fromEntries(rows.map((r) => [r.name, r.url]))).toEqual({
      "converge-openapi": "http://127.0.0.2:12008/openapi-mcp/abc-123/mcp",
      "converge-other": urls[1],
    });
  });
});
