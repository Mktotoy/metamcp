/**
 * `/admin-mcp` with a real MCP client against a real Postgres: who it answers,
 * what its replies leave out, and that a bulk change carries the reason, the
 * audit row and the change budget of `/trpc`.
 *
 * GATING: opt-in via TEST_DATABASE_URL, never DATABASE_URL.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import {
  createFixture,
  type Fixture,
} from "../trpc/admin-plane-integration-fixture";

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL;
const HOST = "relay.tailnet.test";
const SECRET = "synthetic-connection-secret";

vi.mock("@/utils/logger", () => ({
  default: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("../lib/metamcp/mcp-server-pool", () => ({
  mcpServerPool: { getLastConnectFailures: () => ({}) },
}));
vi.mock("../lib/metamcp/metamcp-server-pool", () => ({
  metaMcpServerPool: {},
}));

describe.skipIf(!TEST_DATABASE_URL)("/admin-mcp (real Postgres)", () => {
  let fx: Fixture;
  let serverUuid: string;
  let namespaceUuid: string;

  const one = async (query: string, params: unknown[]) =>
    (await fx.suiteLock.query(query, params)).rows;

  beforeAll(async () => {
    process.env.ADMIN_MCP_HOSTS = HOST;
    fx = await createFixture(TEST_DATABASE_URL as string, "adminmcp");
    namespaceUuid = await fx.namespace(`adminmcp-${fx.run}`);
    [{ uuid: serverUuid }] = await one(
      `INSERT INTO mcp_servers (name, type, url, headers, env)
       VALUES ($1, 'STREAMABLE_HTTP', $2, $3, $4) RETURNING uuid`,
      [
        `adminmcp-${fx.run}`,
        `https://upstream.test/${SECRET}`,
        { "x-secret-name": SECRET },
        { SECRET_ENV_NAME: SECRET },
      ],
    );
    await one(
      `INSERT INTO namespace_server_mappings (namespace_uuid, mcp_server_uuid)
       VALUES ($1, $2)`,
      [namespaceUuid, serverUuid],
    );
    for (const [name, annotations] of [
      ["read_a", { readOnlyHint: true }],
      ["delete_b", { destructiveHint: true }],
      ["delete_c", { destructiveHint: true }],
    ]) {
      await one(
        `WITH tool AS (
           INSERT INTO tools (name, tool_schema, mcp_server_uuid, annotations)
           VALUES ($1, '{"type":"object"}', $2, $3) RETURNING uuid)
         INSERT INTO namespace_tool_mappings
           (namespace_uuid, tool_uuid, mcp_server_uuid)
         SELECT $4, uuid, $2 FROM tool`,
        [name, serverUuid, annotations, namespaceUuid],
      );
    }
    // A tool the server listed since: no row in the namespace yet.
    await one(
      `INSERT INTO tools (name, tool_schema, mcp_server_uuid, annotations)
       VALUES ('delete_new', '{"type":"object"}', $1, $2)`,
      [serverUuid, { destructiveHint: true }],
    );
  });

  afterAll(async () => {
    delete process.env.ADMIN_MCP_HOSTS;
    if (serverUuid) {
      await one(`DELETE FROM mcp_servers WHERE uuid = $1`, [serverUuid]);
    }
    await fx?.close();
  });

  const post = (headers: Record<string, string>, host = HOST) =>
    fetch(`${fx.base}/admin-mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "x-forwarded-host": host,
        ...headers,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
  const bearer = (key: string) => ({ authorization: `Bearer ${key}` });

  async function withClient<T>(run: (client: Client) => Promise<T>) {
    const client = new Client({ name: "itest", version: "1" });
    await client.connect(
      new StreamableHTTPClientTransport(new URL(`${fx.base}/admin-mcp`), {
        requestInit: {
          headers: { "x-forwarded-host": HOST, ...bearer(fx.operator.key) },
        },
      }),
    );
    try {
      return await run(client);
    } finally {
      await client.close();
    }
  }

  const callTool = (name: string, args: Record<string, unknown> = {}) =>
    withClient(async (client) => {
      const result = await client.callTool({ name, arguments: args });
      const [{ text }] = result.content as Array<{ text: string }>;
      return { isError: result.isError === true, text };
    });

  const statuses = async () =>
    Object.fromEntries(
      (
        await one(
          `SELECT t.name, m.status FROM namespace_tool_mappings m
             JOIN tools t ON t.uuid = m.tool_uuid
            WHERE m.namespace_uuid = $1`,
          [namespaceUuid],
        )
      ).map((row) => [row.name, row.status]),
    );

  it("answers an operator key on a named host and nobody else", async () => {
    const operator = bearer(fx.operator.key);
    expect((await post(operator)).status).toBe(200);
    expect((await post(operator, "relay.example.test")).status).toBe(404);
    expect((await post({})).status).toBe(401);
    expect((await post(bearer("sk_mt_unknown"))).status).toBe(401);
    expect((await post(bearer(fx.sync.key))).status).toBe(403);
    // A browser session is not a credential here, even an administrator's.
    expect((await post({ cookie: fx.ownerCookie })).status).toBe(401);
  });

  it("re-reads the owner's role and account on every request", async () => {
    const set = (column: string, value: unknown) =>
      one(`UPDATE users SET ${column} = $1 WHERE id = $2`, [value, fx.ownerId]);
    try {
      await set("role", "member");
      expect((await post(bearer(fx.operator.key))).status).toBe(403);
      await set("role", "admin");
      await set("disabled", true);
      expect((await post(bearer(fx.operator.key))).status).toBe(401);
    } finally {
      await set("role", "admin");
      await set("disabled", false);
    }
    expect((await post(bearer(fx.operator.key))).status).toBe(200);
  });

  it("offers reads and one write, and no reply carries connection detail", async () => {
    const { tools } = await withClient((client) => client.listTools());
    expect(
      tools.map((tool) => [tool.name, tool.annotations?.readOnlyHint]),
    ).toEqual([
      ["list_servers", true],
      ["list_namespaces", true],
      ["list_endpoints", true],
      ["list_tools", true],
      ["set_tools_status", false],
    ]);

    const replies = await Promise.all([
      callTool("list_servers"),
      callTool("list_namespaces"),
      callTool("list_endpoints"),
      callTool("list_tools", { namespace_uuid: namespaceUuid }),
    ]);
    expect(replies.map((reply) => reply.isError)).toEqual(
      replies.map(() => false),
    );
    expect(replies[0].text).toContain(serverUuid);
    const all = replies.map((reply) => reply.text).join();
    for (const hidden of [
      SECRET,
      "upstream.test",
      "x-secret-name",
      "SECRET_ENV_NAME",
    ]) {
      expect(all).not.toContain(hidden);
    }
    const { namespaces } = JSON.parse(replies[1].text);
    expect(
      namespaces.find((n: { uuid: string }) => n.uuid === namespaceUuid),
    ).toMatchObject({ tools: 4, served_tools: 4 });
  });

  it("changes exactly the tools list_tools shows for the same filters, audited with the reason", async () => {
    const filters = {
      namespace_uuid: namespaceUuid,
      server_uuid: serverUuid,
      name_includes: "DELETE",
      access: "destructive",
    };
    const shown = JSON.parse((await callTool("list_tools", filters)).text);
    expect(shown).toMatchObject({ total: 3, active: 3 });
    expect(
      shown.tools.map((t: { name: string; has_setting: boolean }) => [
        t.name,
        t.has_setting,
      ]),
    ).toEqual([
      ["delete_b", true],
      ["delete_c", true],
      ["delete_new", false],
    ]);

    const off = await callTool("set_tools_status", {
      ...filters,
      status: "INACTIVE",
      reason: "lighter listing",
    });
    expect(JSON.parse(off.text)).toEqual({ matched: 3, changed: 3 });
    expect(await statuses()).toEqual({
      read_a: "ACTIVE",
      delete_b: "INACTIVE",
      delete_c: "INACTIVE",
      delete_new: "INACTIVE",
    });

    await callTool("set_tools_status", {
      ...filters,
      status: "ACTIVE",
      reason: "undo",
    });
    const rows = await fx.auditNow(
      `action = 'namespace.tool_status_bulk' AND target_id = $1`,
      [namespaceUuid],
    );
    expect(rows).toMatchObject([
      {
        actor_type: "api_key",
        actor_id: fx.operator.uuid,
        detail: {
          status: "INACTIVE",
          changed: 3,
          reason: "lighter listing",
          budget_class: "tighten",
        },
      },
      { detail: { status: "ACTIVE", reason: "undo", budget_class: "loosen" } },
    ]);
  });

  it("needs a filter or every_tool, never both, and a reason", async () => {
    const before = await statuses();
    const base = {
      namespace_uuid: namespaceUuid,
      status: "INACTIVE",
      reason: "test",
    };
    for (const args of [
      base,
      { ...base, every_tool: true, access: "destructive" },
      { ...base, access: "destructive", reason: undefined },
      { ...base, access: "destructive", reason: "\u202e" },
      { ...base, access: "destructive", name_includes: " " },
    ]) {
      expect((await callTool("set_tools_status", args)).isError).toBe(true);
    }
    expect(await statuses()).toEqual(before);
  });

  it("refuses a switch on over the grant budget and changes nothing", async () => {
    await callTool("set_tools_status", {
      namespace_uuid: namespaceUuid,
      every_tool: true,
      status: "INACTIVE",
      reason: "test",
    });
    const before = await statuses();
    process.env.ADMIN_PLANE_BUDGET_OPERATOR_GRANT = "0";
    try {
      const refused = await callTool("set_tools_status", {
        namespace_uuid: namespaceUuid,
        every_tool: true,
        status: "ACTIVE",
        reason: "test",
      });
      expect(refused.isError).toBe(true);
      expect(refused.text).toContain("grant limit");
    } finally {
      delete process.env.ADMIN_PLANE_BUDGET_OPERATOR_GRANT;
    }
    expect(await statuses()).toEqual(before);
  });
});
