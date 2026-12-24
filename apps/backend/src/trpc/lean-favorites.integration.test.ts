/**
 * Favorites of a lean endpoint against a real Postgres: migration 0053, what
 * the panel stores, and the ranking read from tool_call_audit.
 *
 * Opt-in via TEST_DATABASE_URL, pointed at a disposable, migrated database.
 */
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { createFixture, type Fixture } from "./admin-plane-integration-fixture";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;

const quiet = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
vi.mock("@/utils/logger", () => ({ default: quiet }));
vi.mock("../lib/metamcp/mcp-server-pool", () => ({ mcpServerPool: {} }));
vi.mock("../lib/metamcp/metamcp-server-pool", () => ({
  metaMcpServerPool: {},
}));

describe.skipIf(!TEST_DATABASE_URL)("lean favorites (real Postgres)", () => {
  let fx: Fixture;
  let endpointUuid: string;
  let namespaceUuid: string;

  beforeAll(async () => {
    fx = await createFixture(TEST_DATABASE_URL as string, "itfav");
    endpointUuid = await fx.endpoint({ name: "fav" });
    const { rows } = await fx.suiteLock.query(
      `SELECT namespace_uuid FROM endpoints WHERE uuid = $1`,
      [endpointUuid],
    );
    namespaceUuid = rows[0].namespace_uuid;
  }, 180_000);

  afterAll(async () => {
    await fx?.close();
  });

  const save = async (over: Record<string, unknown>) =>
    (
      await fx.trpc(
        "frontend.endpointPresentation.set",
        {
          endpoint_uuid: endpointUuid,
          title: null,
          instructions: null,
          tool_listing: "lean",
          omit_output_schemas: false,
          ...over,
        },
        "mutation",
        { cookie: fx.ownerCookie },
      )
    ).data as { success?: boolean; data?: Record<string, unknown> } | undefined;

  const calls = (
    tool: string,
    count: number,
    daysAgo: number,
    over: { success?: boolean; namespace?: string } = {},
  ) =>
    fx.suiteLock.query(
      `INSERT INTO tool_call_audit
         (namespace_uuid, server_name, tool_name, success, called_at)
       SELECT $1, 'srv', $2, $3,
              date_trunc('day', now(), 'UTC') + interval '1 minute'
                - $4 * interval '1 day'
         FROM generate_series(1, $5)`,
      [
        over.namespace ?? namespaceUuid,
        tool,
        over.success ?? true,
        daysAgo,
        count,
      ],
    );

  it("migration 0053 can run twice", async () => {
    const sql = readFileSync(
      path.resolve(__dirname, "../../drizzle/0053_lean_favorites.sql"),
      "utf8",
    );
    for (const statement of sql.split("--> statement-breakpoint")) {
      await fx.suiteLock.query(statement);
    }
  });

  it("stores the settings and refuses values out of bounds", async () => {
    const saved = await save({
      favorite_count: 5,
      pinned_tools: ["srv__a", "srv__a"],
    });
    expect(saved?.data).toMatchObject({
      favorite_count: 5,
      pinned_tools: ["srv__a"],
    });
    for (const bad of [
      { favorite_count: 11 },
      { pinned_tools: ["no separator"] },
      { pinned_tools: Array.from({ length: 11 }, (_, i) => `srv__${i}`) },
    ]) {
      expect((await save(bad))?.success).not.toBe(true);
    }
  });

  it("ranks by recent successful calls of this namespace, today left out", async () => {
    await calls("old", 6, 43);
    await calls("recent", 3, 1);
    await calls("once", 1, 1);
    await calls("failed", 9, 1, { success: false });
    await calls("today", 9, 0);
    await calls("elsewhere", 9, 1, { namespace: randomUUID() });
    await calls("ancient", 90, 70);
    const { endpointPresentationRepository } = await import(
      "../db/repositories/endpoint-presentation.repo"
    );
    const ranked = (limit: number) =>
      endpointPresentationRepository.mostUsedTools(endpointUuid, limit);
    expect(await ranked(10)).toEqual(["srv__recent", "srv__once", "srv__old"]);
    expect(await ranked(1)).toEqual(["srv__recent"]);
  });
});
