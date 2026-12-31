/**
 * A server set aside, against a real Postgres: nothing serves it or connects
 * to it, its configuration and its mounts stay, and it comes back as it was.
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
const pool = vi.hoisted(() => ({
  cleanupIdleSession: vi.fn(async () => {}),
  invalidateServerConnection: vi.fn(async () => {}),
  ensureIdleSessionForNewServer: vi.fn(async () => {}),
  getLastConnectFailures: () => ({}),
}));
vi.mock("../lib/metamcp/mcp-server-pool", () => ({ mcpServerPool: pool }));
vi.mock("../lib/metamcp/metamcp-server-pool", () => ({
  metaMcpServerPool: {
    invalidateIdleServers: vi.fn(async () => {}),
    invalidateOpenApiSessions: vi.fn(async () => {}),
  },
}));

describe.skipIf(!TEST_DATABASE_URL)("server set aside (real Postgres)", () => {
  let fx: Fixture;
  const server = randomUUID();
  const foreign = randomUUID();
  const namespace = randomUUID();
  const name = `aside-${server.slice(0, 8)}`;

  const setAside = async (uuid: string, aside: boolean) =>
    (
      await fx.trpc(
        "frontend.mcpServers.setAside",
        { uuid, aside },
        "mutation",
        { cookie: fx.ownerCookie },
      )
    ).data as { success: boolean; message?: string };

  const row = async (uuid: string) =>
    (
      await fx.suiteLock.query(`SELECT * FROM mcp_servers WHERE uuid = $1`, [
        uuid,
      ])
    ).rows[0];

  /** What every reader that decides on serving or connecting answers. */
  const readers = async () => {
    const {
      getMcpServers,
      getNamespaceListingServers,
      getNamespaceServerStates,
    } = await import("../lib/metamcp/fetch-metamcp");
    const { findNamespaceServerUuidsByName } = await import(
      "../lib/metamcp/metamcp-middleware/namespace-server-lookup"
    );
    const { serverErrorTracker } = await import(
      "../lib/metamcp/server-error-tracker"
    );
    const { namespaceWeightsRepository } = await import(
      "../db/repositories/namespace-weights.repo"
    );
    const weights = await namespaceWeightsRepository.listAccessibleToUser("x");
    return {
      routable: Object.keys(await getMcpServers(namespace)),
      withInactive: Object.keys(await getMcpServers(namespace, true)),
      listed: Object.keys(
        (await getNamespaceListingServers(namespace)).routable,
      ),
      states: (await getNamespaceServerStates(namespace)).map((s) => s.uuid),
      callable: await findNamespaceServerUuidsByName(namespace, name, "active"),
      blocked: await serverErrorTracker.isServerInErrorState(server),
      servedTools: weights.find((w) => w.namespaceUuid === namespace)
        ?.servedTools,
    };
  };
  const IN_SERVICE = {
    routable: [server],
    withInactive: [server],
    listed: [server],
    states: [server],
    callable: [server],
    blocked: false,
    servedTools: 1,
  };

  beforeAll(async () => {
    fx = await createFixture(TEST_DATABASE_URL as string, "itaside");
    const q = (sql: string, args: unknown[]) => fx.suiteLock.query(sql, args);
    await q(
      `INSERT INTO mcp_servers (uuid, name, type, url, headers)
       VALUES ($1, $2, 'STREAMABLE_HTTP', 'http://aside.example/mcp', '{"x-k":"v"}')`,
      [server, name],
    );
    await q(`INSERT INTO namespaces (uuid, name) VALUES ($1, $2)`, [
      namespace,
      name,
    ]);
    await q(
      `INSERT INTO namespace_server_mappings (namespace_uuid, mcp_server_uuid)
       VALUES ($1, $2)`,
      [namespace, server],
    );
    await q(
      `INSERT INTO tools (name, tool_schema, mcp_server_uuid)
       VALUES ('find', '{"type":"object"}', $1)`,
      [server],
    );
    await q(`INSERT INTO users (id, name, email) VALUES ($1, 'other', $2)`, [
      foreign,
      `${foreign}@example.com`,
    ]);
    await q(
      `INSERT INTO mcp_servers (uuid, name, type, url, user_id)
       VALUES ($1::uuid, $2, 'STREAMABLE_HTTP', 'http://other.example/mcp', $1::text)`,
      [foreign, `${name}-other`],
    );
  }, 180_000);

  afterAll(async () => {
    await fx?.suiteLock.query(`DELETE FROM namespaces WHERE uuid = $1`, [
      namespace,
    ]);
    await fx?.suiteLock.query(
      `DELETE FROM mcp_servers WHERE uuid IN ($1, $2)`,
      [server, foreign],
    );
    await fx?.suiteLock.query(`DELETE FROM users WHERE id = $1`, [foreign]);
    await fx?.close();
  });

  it("migration 0054 can run twice", async () => {
    await fx.suiteLock.query(
      readFileSync(
        path.resolve(__dirname, "../../drizzle/0054_server_set_aside.sql"),
        "utf8",
      ),
    );
  });

  it("stops serving it, keeps everything, and brings it back", async () => {
    await fx.suiteLock.query(
      `UPDATE mcp_servers SET error_status = 'ERROR' WHERE uuid = $1`,
      [server],
    );
    const { refusedCredentials } = await import(
      "../lib/metamcp/refused-credentials"
    );
    const { onNamespaceMountChange } = await import(
      "../lib/metamcp/namespace-mount-events"
    );
    refusedCredentials.note(server, "session");
    const told = vi.fn();
    const stop = onNamespaceMountChange(namespace, told);

    expect(await setAside(server, true)).toEqual({ success: true });
    expect(await readers()).toEqual({
      routable: [],
      withInactive: [],
      listed: [],
      states: [],
      callable: [],
      blocked: true,
      servedTools: 0,
    });
    expect(pool.invalidateServerConnection).toHaveBeenCalledWith(
      expect.any(String),
      server,
    );
    expect(refusedCredentials.has(server)).toBe(false);
    expect(told).toHaveBeenCalledWith(server);

    const aside = await row(server);
    expect(aside).toMatchObject({
      url: "http://aside.example/mcp",
      headers: { "x-k": "v" },
      error_status: "NONE",
    });
    // Asking twice keeps the first date.
    await setAside(server, true);
    expect((await row(server)).set_aside_at).toEqual(aside.set_aside_at);

    expect(await setAside(server, false)).toEqual({ success: true });
    expect(await readers()).toEqual(IN_SERVICE);
    expect(pool.ensureIdleSessionForNewServer).toHaveBeenCalledTimes(1);
    expect(told).toHaveBeenCalledTimes(3);
    stop();
  });

  it("does not touch a server another person owns", async () => {
    expect((await setAside(foreign, true)).success).toBe(false);
    expect((await row(foreign)).set_aside_at).toBeNull();
  });
});
