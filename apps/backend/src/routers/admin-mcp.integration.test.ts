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
  metaMcpServerPool: {
    ensureIdleServerForNewNamespace: async () => {},
    invalidateIdleServer: async () => {},
    invalidateOpenApiSessions: async () => {},
  },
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
    if (fx) {
      const mine = [`adminmcp-%-${fx.run}`];
      await one(`DELETE FROM endpoints WHERE name LIKE $1`, mine);
      await one(`DELETE FROM namespaces WHERE name LIKE $1`, mine);
      await one(`DELETE FROM mcp_servers WHERE name LIKE $1`, mine);
    }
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

  it("offers reads, writes without a delete, and no reply carries connection detail", async () => {
    const { tools } = await withClient((client) => client.listTools());
    expect(
      tools.map((tool) => [tool.name, tool.annotations?.readOnlyHint]),
    ).toEqual([
      ["list_servers", true],
      ["list_namespaces", true],
      ["list_endpoints", true],
      ["list_tools", true],
      ["set_tools_status", false],
      ["create_namespace", false],
      ["update_namespace", false],
      ["set_namespace_includes", false],
      ["create_endpoint", false],
      ["set_endpoint_presentation", false],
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

  describe("arranging servers into namespaces", () => {
    const reason = "sorting servers";
    const ok = async (name: string, args: Record<string, unknown>) => {
      const reply = await callTool(name, { reason, ...args });
      expect(reply.text).not.toMatch(/^Internal/);
      expect(reply.isError, reply.text).toBe(false);
      return JSON.parse(reply.text);
    };
    const refusal = async (name: string, args: Record<string, unknown>) => {
      const reply = await callTool(name, { reason, ...args });
      expect(reply.isError).toBe(true);
      return reply.text;
    };
    const label = (name: string) => `adminmcp-${name}-${fx.run}`;
    const privateServer = async (name: string) =>
      (
        await one(
          `INSERT INTO mcp_servers (name, type, url, user_id)
           VALUES ($1, 'STREAMABLE_HTTP', 'https://upstream.test/x', $2)
           RETURNING uuid`,
          [label(name), fx.ownerId],
        )
      )[0].uuid as string;
    const listed = async (uuid: string) =>
      (await ok("list_namespaces", {})).namespaces.find(
        (n: { uuid: string }) => n.uuid === uuid,
      );

    it("builds a group, a sub-group and an endpoint, each audited with the reason", async () => {
      const [a, b] = [await privateServer("a"), await privateServer("b")];
      const child = await ok("create_namespace", {
        name: label("child"),
        server_uuids: [a],
      });
      const parent = await ok("create_namespace", { name: label("parent") });
      expect(
        await ok("set_namespace_includes", {
          namespace_uuid: parent.uuid,
          included_namespace_uuids: [child.uuid],
        }),
      ).toEqual({
        includes: [{ uuid: child.uuid, name: label("child") }],
        servers: [label("a")],
      });

      // A change to the parent's own servers leaves the inherited one alone.
      const update = { namespace_uuid: parent.uuid, description: "All" };
      expect(
        (await ok("update_namespace", { ...update, add_server_uuids: [b] }))
          .servers,
      ).toEqual([label("a"), label("b")]);
      expect(
        await one(
          `SELECT mcp_server_uuid AS uuid FROM namespace_server_mappings
            WHERE namespace_uuid = $1 AND inherited`,
          [parent.uuid],
        ),
      ).toEqual([{ uuid: a }]);
      expect(
        await refusal("update_namespace", {
          namespace_uuid: parent.uuid,
          remove_server_uuids: [a],
        }),
      ).toContain("comes from an included namespace");
      expect(
        (
          await ok("update_namespace", {
            namespace_uuid: parent.uuid,
            remove_server_uuids: [b],
          })
        ).servers,
      ).toEqual([label("a")]);
      expect(await listed(parent.uuid)).toMatchObject({
        name: label("parent"),
        description: "All",
        visibility: "private",
        includes: [{ uuid: child.uuid }],
      });

      const endpoint = await ok("create_endpoint", {
        name: label("ep"),
        namespace_uuid: child.uuid,
        api_key_auth: false,
      });
      expect(endpoint.url).toMatch(new RegExp(`/metamcp/${label("ep")}/mcp$`));
      expect(
        await one(
          `SELECT user_id, enable_oauth, enable_api_key_auth
             FROM endpoints WHERE uuid = $1`,
          [endpoint.uuid],
        ),
      ).toEqual([
        { user_id: fx.ownerId, enable_oauth: true, enable_api_key_auth: false },
      ]);

      const audited = async (action: string, target: string) =>
        (
          await fx.auditNow(`action = $2 AND target_id = $1`, [target, action])
        ).map((row) => {
          const detail = row.detail as Record<string, unknown>;
          return [detail.reason, detail.budget_class];
        });
      expect(await audited("namespace.create", parent.uuid)).toEqual([
        [reason, "loosen"],
      ]);
      expect(await audited("namespace.includes", parent.uuid)).toEqual([
        [reason, "loosen"],
      ]);
      expect(await audited("namespace.update", parent.uuid)).toEqual([
        [reason, "loosen"],
        [reason, "change"],
      ]);
      expect(await audited("endpoint.create", endpoint.uuid)).toEqual([
        [reason, "loosen"],
      ]);

      await ok("set_namespace_includes", {
        namespace_uuid: parent.uuid,
        included_namespace_uuids: [],
      });
      expect((await listed(parent.uuid)).includes).toEqual([]);
    });

    it("sets what an endpoint presents, leaves the rest alone and audits it", async () => {
      const ns = await ok("create_namespace", { name: label("lean") });
      const { uuid } = await ok("create_endpoint", {
        name: label("lean"),
        namespace_uuid: ns.uuid,
      });
      const tool = "set_endpoint_presentation";
      const args = { endpoint_uuid: uuid };
      const set = (change: Record<string, unknown>) =>
        ok(tool, { ...args, ...change });
      const shown = async () =>
        (await ok("list_endpoints", {})).endpoints.find(
          (e: { uuid: string }) => e.uuid === uuid,
        ).presentation;
      const none = {
        title: null,
        instructions: null,
        tool_listing: "full",
        pinned_tools: [],
        most_used_count: 0,
      };
      expect(await shown()).toEqual(none);

      const texts = { title: "Desk", instructions: "Be brief." };
      expect(await set(texts)).toEqual({ uuid, ...none, ...texts });
      await set({ tool_listing: "lean", include_most_used: true });
      const lean = {
        ...texts,
        tool_listing: "lean",
        pinned_tools: ["srv__a"],
        most_used_count: 10,
      };
      expect(await set({ pinned_tools: ["srv__a", "srv__a"] })).toEqual({
        uuid,
        ...lean,
      });
      expect(await shown()).toEqual(lean);

      for (const [change, message] of [
        [{}, "Nothing to change"],
        [{ title: "two\nlines" }, "title: Must be a single line"],
        [{ instructions: "x".repeat(1501) }, "1500 characters or fewer"],
        [{ pinned_tools: ["no separator"] }, "server__tool"],
        [{ tool_listing: "full", reason: undefined }, "reason"],
        [
          { pinned_tools: Array.from({ length: 11 }, (_, i) => `srv__${i}`) },
          "pinned_tools",
        ],
        [
          {
            endpoint_uuid: "11111111-1111-4111-8111-111111111111",
            tool_listing: "full",
          },
          "Endpoint not found",
        ],
      ] as const) {
        expect(await refusal(tool, { ...args, ...change })).toContain(message);
      }
      process.env.ADMIN_PLANE_BUDGET_OPERATOR_TOTAL = "1";
      try {
        expect(
          await refusal(tool, { ...args, tool_listing: "full" }),
        ).toContain("change budget");
      } finally {
        delete process.env.ADMIN_PLANE_BUDGET_OPERATOR_TOTAL;
      }
      expect(await shown()).toEqual(lean);

      await set({
        title: "",
        instructions: "",
        tool_listing: "full",
        pinned_tools: [],
        include_most_used: false,
      });
      expect(await shown()).toEqual(none);
      const rows = await fx.auditNow(
        `action = 'endpoint.presentation.set' AND target_id = $1`,
        [uuid],
      );
      expect(rows).toHaveLength(4);
      expect(rows[0]).toMatchObject({
        actor_type: "api_key",
        actor_id: fx.operator.uuid,
        detail: { reason, budget_class: "change", ...texts },
      });
    });

    it("says why it refuses, and writes nothing", async () => {
      const secret = await privateServer("private");
      const open = await ok("create_namespace", {
        name: label("public"),
        visibility: "public",
      });
      const mine = await ok("create_namespace", { name: label("mine") });
      expect(
        await refusal("update_namespace", {
          namespace_uuid: open.uuid,
          add_server_uuids: [secret],
        }),
      ).toContain(
        `Public namespaces can only contain public MCP servers. Server "${label("private")}" is private`,
      );
      expect(
        await refusal("set_namespace_includes", {
          namespace_uuid: open.uuid,
          included_namespace_uuids: [mine.uuid],
        }),
      ).toContain("can only include public namespaces");
      expect(
        await refusal("create_namespace", {
          name: label("MINE").toLowerCase(),
        }),
      ).toContain("already exists");
      expect(
        await refusal("create_namespace", { name: "Union Indépendants" }),
      ).toContain("unaccented letters");
      expect(
        await refusal("update_namespace", { namespace_uuid: mine.uuid }),
      ).toContain("Nothing to change");
      expect(
        await refusal("create_endpoint", {
          name: label("noauth"),
          namespace_uuid: mine.uuid,
          oauth: false,
          api_key_auth: false,
        }),
      ).not.toContain("Internal");
      await refusal("create_namespace", {
        name: label("noreason"),
        reason: undefined,
      });
      expect(
        await one(
          `SELECT 1 FROM namespace_server_mappings WHERE namespace_uuid = $1`,
          [open.uuid],
        ),
      ).toEqual([]);
    });

    it("rolls an include back when the grant budget is spent", async () => {
      const [p, c] = [
        await ok("create_namespace", { name: label("p") }),
        await ok("create_namespace", { name: label("c") }),
      ];
      process.env.ADMIN_PLANE_BUDGET_OPERATOR_GRANT = "0";
      try {
        expect(
          await refusal("set_namespace_includes", {
            namespace_uuid: p.uuid,
            included_namespace_uuids: [c.uuid],
          }),
        ).toContain("grant limit");
      } finally {
        delete process.env.ADMIN_PLANE_BUDGET_OPERATOR_GRANT;
      }
      expect((await listed(p.uuid)).includes).toEqual([]);
    });
  });
});
