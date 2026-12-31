/**
 * What an MCP client is told about a server of its endpoint that is signed
 * out, through a real `createServer` and a real SDK client. One backend serves
 * a tool, the other answers its connect with nothing, as a refused one does.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPError } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  type CallToolResult,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { FakeToolMappingState } from "./metamcp-middleware/tool-mapping-db.fixtures";

const { state, sessions, needReauth, users, rows } = vi.hoisted(() => ({
  state: {
    servers: [],
    mappings: [],
    mounts: [],
    namespaces: [],
  } as FakeToolMappingState,
  sessions: new Map<string, unknown>(),
  needReauth: vi.fn(),
  users: { admin: "admin", member: "member" } as Record<string, string>,
  rows: {} as Record<string, { type: string; user_id: string | null }>,
}));

vi.mock("@/utils/logger", () => ({
  default: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock("drizzle-orm", async (importOriginal) => ({
  ...(await importOriginal<typeof import("drizzle-orm")>()),
  ...(await import("./metamcp-middleware/tool-mapping-db.fixtures"))
    .drizzleConditionStubs,
}));
vi.mock(
  "../../db/schema",
  async () =>
    (await import("./metamcp-middleware/tool-mapping-db.fixtures"))
      .toolMappingSchemaStub,
);
vi.mock("../../db", async () => ({
  db: (
    await import("./metamcp-middleware/tool-mapping-db.fixtures")
  ).createToolMappingDb(state, []),
}));
vi.mock("../../db/repositories/namespaces.repo", () => ({
  namespacesRepository: { findServersForNamespaceToolName: async () => [] },
}));
vi.mock("../../db/repositories/oauth-sessions.repo", () => ({
  oauthSessionsRepository: { listNeedingReauth: needReauth },
}));
vi.mock("../../db/repositories/users.repo", () => ({
  usersRepository: { findRoleById: async (id: string) => users[id] },
}));
vi.mock("../../db/repositories/mcp-servers.repo", () => ({
  mcpServersRepository: { findByUuid: async (uuid: string) => rows[uuid] },
}));
vi.mock("../../trpc/tools.impl", () => ({
  toolsImplementations: { syncFromListing: async () => undefined },
}));
vi.mock("../config.service", () => ({
  configService: {
    getMcpResetTimeoutOnProgress: async () => false,
    getMcpTimeout: async () => 5_000,
    getMcpMaxTotalTimeout: async () => 60_000,
    getMcpToolCallReconnectWarmupTimeout: async () => 0,
  },
}));
vi.mock("./fetch-metamcp", () => {
  const params = async () =>
    Object.fromEntries(
      state.servers.map(({ uuid, name }) => [
        uuid,
        { uuid, name, type: "STREAMABLE_HTTP" },
      ]),
    );
  return {
    getMcpServers: params,
    getNamespaceListingServers: async () => ({
      routable: await params(),
      errorGated: {},
    }),
    getNamespaceServerStates: async () =>
      state.mounts.map((mount) => ({
        uuid: mount.serverUuid,
        name:
          state.servers.find((s) => s.uuid === mount.serverUuid)?.name ?? "",
        mountStatus: mount.status ?? "ACTIVE",
        errorStatus: "NONE",
      })),
  };
});
vi.mock("./mcp-server-pool", () => ({
  mcpServerPool: {
    getSession: async (_session: string, uuid: string) => sessions.get(uuid),
    invalidateServerConnection: vi.fn(),
    cleanupSession: vi.fn(),
    isPooledClient: () => true,
    probeServerTools: async () => false,
    getPoolStatus: () => ({ idle: 1, active: 1 }),
  },
}));
vi.mock("./cold-connect-broker-fallback", () => ({
  resolveColdConnectBrokerFallback: () => undefined,
}));
vi.mock("./tool-call-warmup", () => ({
  acquireSessionWithBoundedWarmup: async () => undefined,
}));

import { runWithCallerContext } from "./caller-context-store";
import { setAuditRecorderForTesting } from "./metamcp-middleware/auditing.functional";
import { clearFilterCache } from "./metamcp-middleware/filter-tools.functional";
import { createServer } from "./metamcp-proxy";
import { refusedCredentials } from "./refused-credentials";
import { toolsSyncCache } from "./tools-sync-cache";

const NS = "ns-reconnect";
const DESK = { uuid: "server-desk", name: "desk" };
const BANK = { uuid: "server-bank", name: "my-bank" };
const LINK = "https://gateway.example.com/reconnect/server-bank";
const BANK_TOOL = "my-bank__balance";

const closers: Array<() => Promise<unknown>> = [];

async function backend(onCall: () => CallToolResult | Error) {
  const server = new Server(
    { name: "backend", version: "1.0.0" },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: [
      {
        name: "read",
        inputSchema: { type: "object" as const },
        annotations: { readOnlyHint: true },
      },
    ],
  }));
  server.setRequestHandler(CallToolRequestSchema, async () => {
    const answer = onCall();
    if (answer instanceof Error) throw answer;
    return answer;
  });
  const [near, far] = InMemoryTransport.createLinkedPair();
  await server.connect(far);
  const client = new Client({ name: "gateway", version: "1.0.0" });
  await client.connect(near);
  closers.push(() => client.close());
  return { client, cleanup: vi.fn(), listChangedSubscribers: new Set() };
}

/** A client of the endpoint, whose every request is made as `userId`. */
async function consumer(userId: string | undefined, lean = false) {
  const { server, cleanup } = await createServer(
    NS,
    `session-${closers.length}`,
    false,
    lean ? { toolListing: "lean", omitOutputSchemas: false } : undefined,
  );
  const [near, far] = InMemoryTransport.createLinkedPair();
  await server.connect(far);
  const deliver = far.onmessage;
  far.onmessage = (message, extra) =>
    runWithCallerContext(userId ? { userId } : undefined, () =>
      deliver?.(message, extra),
    );
  const client = new Client({ name: "consumer", version: "1.0.0" });
  await client.connect(near);
  closers.push(() => client.close(), cleanup);
  return {
    names: async () => (await client.listTools()).tools.map((t) => t.name),
    client,
    call: async (name: string, args: Record<string, unknown> = {}) => {
      const result = (await client.callTool({
        name,
        arguments: args,
      })) as CallToolResult;
      return {
        isError: result.isError === true,
        text: result.content
          .map((block) => (block.type === "text" ? block.text : ""))
          .join("\n"),
      };
    },
  };
}

beforeEach(async () => {
  vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://gateway.example.com/");
  vi.stubEnv("UPSTREAM_OAUTH_REDIRECT_BASE", "");
  setAuditRecorderForTesting(async () => undefined);
  clearFilterCache();
  toolsSyncCache.clear(DESK.uuid);
  state.namespaces = [{ uuid: NS, toolPolicy: "allow_all" }] as never;
  state.servers = [DESK, BANK];
  state.mounts = [DESK, BANK].map(({ uuid }) => ({
    namespaceUuid: NS,
    serverUuid: uuid,
  }));
  rows[DESK.uuid] = { type: "STREAMABLE_HTTP", user_id: null };
  rows[BANK.uuid] = { type: "STREAMABLE_HTTP", user_id: null };
  needReauth.mockReset().mockResolvedValue([BANK.uuid]);
  sessions.clear();
  sessions.set(
    DESK.uuid,
    await backend(() => ({ content: [{ type: "text", text: "ran" }] })),
  );
});

afterEach(async () => {
  for (const close of closers.splice(0).reverse()) await close();
  refusedCredentials.clear(DESK.uuid);
  refusedCredentials.clear(BANK.uuid);
  setAuditRecorderForTesting(null as never);
  vi.unstubAllEnvs();
});

describe("a full listing", () => {
  it("adds a tool that names the signed-out server and answers with its link", async () => {
    const { client, call } = await consumer("admin");
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual([
      "desk__read",
      "reconnect_servers",
    ]);
    expect(tools[1]?.description).toContain('"my-bank"');
    const { isError, text } = await call("reconnect_servers");
    expect(isError).toBe(false);
    expect(text).toContain(LINK);
  });

  it("lists only that tool when nothing else is left, instead of failing", async () => {
    state.servers = [BANK];
    state.mounts = [{ namespaceUuid: NS, serverUuid: BANK.uuid }];
    expect(await (await consumer("admin")).names()).toEqual([
      "reconnect_servers",
    ]);
  });

  it("still fails when a server that is not signed out is unreachable too", async () => {
    sessions.clear();
    await expect((await consumer("admin")).names()).rejects.toThrow(
      /could not reach/,
    );
  });

  it.each([
    ["a member", "member"],
    ["a caller without an account", undefined],
  ])("tells %s nothing", async (_who, userId) => {
    const { names, call } = await consumer(userId);
    expect(await names()).toEqual(["desk__read"]);
    expect((await call("reconnect_servers")).text).not.toContain("bank");
    await expect(call(BANK_TOOL)).rejects.toThrow(/unavailable/);
  });

  it.each([
    ["everything is signed in", () => needReauth.mockResolvedValue([])],
    [
      "the server belongs to someone else",
      () => Object.assign(rows[BANK.uuid] ?? {}, { user_id: "other" }),
    ],
    [
      "the server is switched off here",
      () => Object.assign(state.mounts[1] ?? {}, { status: "INACTIVE" }),
    ],
    [
      "the sign-in state cannot be read",
      () => needReauth.mockRejectedValue(new Error("no database")),
    ],
  ])("adds nothing when %s", async (_why, arrange) => {
    arrange();
    expect(await (await consumer("admin")).names()).toEqual(["desk__read"]);
  });
});

describe("a call", () => {
  it("to a signed-out server answers with its link", async () => {
    const { isError, text } = await (await consumer("admin")).call(BANK_TOOL);
    expect(isError).toBe(true);
    expect(text).toContain(LINK);
  });

  it("the backend refuses with 401 answers with the link once it is flagged", async () => {
    needReauth.mockResolvedValue([]);
    const session = (await backend(() => ({ content: [] }))) as {
      client: Client;
    };
    const real = session.client.request.bind(session.client);
    session.client.request = (async (
      request: { method: string },
      ...rest: never[]
    ) => {
      if (request.method !== "tools/call") {
        return (real as (...a: unknown[]) => unknown)(request, ...rest);
      }
      // What the fetch wrapper does on a 401 that a refresh did not fix.
      refusedCredentials.note(BANK.uuid, "session");
      throw new StreamableHTTPError(401, "Error POSTing to endpoint: no");
    }) as never;
    sessions.set(BANK.uuid, session);
    const { names, call } = await consumer("admin");
    expect(await names()).toEqual(["desk__read", "my-bank__read"]);
    const { isError, text } = await call("my-bank__read");
    expect(isError).toBe(true);
    expect(text).toContain(LINK);
  });

  it("to a server that works is untouched", async () => {
    expect(await (await consumer("admin")).call("desk__read")).toEqual({
      isError: false,
      text: "ran",
    });
  });
});

describe("a lean listing", () => {
  it("keeps its four tools, and a search names the signed-out server", async () => {
    const { names, call } = await consumer("admin", true);
    expect(await names()).toEqual([
      "search_tools",
      "describe_tool",
      "call_tool",
      "call_write_tool",
    ]);
    const { isError, text } = await call("search_tools", { query: "balance" });
    expect(isError).toBe(false);
    expect(text).toContain(`"my-bank": ${LINK}`);
  });

  it.each(["call_tool", "call_write_tool"])(
    "answers %s with the link",
    async (via) => {
      const { call } = await consumer("admin", true);
      const { isError, text } = await call(via, { name: BANK_TOOL });
      expect(isError).toBe(true);
      expect(text).toContain(LINK);
    },
  );

  it("describes a tool of a working server without a word about the other", async () => {
    const { call } = await consumer("admin", true);
    const describe = (name: string) => call("describe_tool", { names: [name] });
    expect((await describe("desk__read")).text).not.toContain("bank");
    expect((await describe(BANK_TOOL)).text).toContain(LINK);
  });

  it("gives the link when no server is left to search", async () => {
    sessions.clear();
    state.servers = [BANK];
    state.mounts = [{ namespaceUuid: NS, serverUuid: BANK.uuid }];
    const { call } = await consumer("admin", true);
    expect((await call("search_tools", { query: "x" })).text).toContain(LINK);
  });

  it("tells a member nothing", async () => {
    const { call } = await consumer("member", true);
    expect((await call("search_tools", { query: "x" })).text).not.toContain(
      "bank",
    );
  });
});
