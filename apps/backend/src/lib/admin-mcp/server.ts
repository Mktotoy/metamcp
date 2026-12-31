/**
 * The administration MCP server: what the gateway holds, arranging servers
 * into namespaces (./namespace-tools), serving one (./endpoint-tools), and
 * switching the tools of a namespace on or off in bulk. Built per request by
 * routers/admin-mcp.
 *
 * Every tool goes through the tRPC router as the calling admin-plane key, so
 * the key's scope, the administrator role, the owner rule, the reason, the
 * change budget and the audit row are the ones `/trpc` applies. Replies are
 * built field by field: no connection detail and no credential name.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { NamespaceToolAccessEnum, ToolStatusEnum } from "@repo/zod-types";
import { z } from "zod";

import { presentationReply, registerEndpointTools } from "./endpoint-tools";
import { type AdminCaller, mountedTools } from "./mounted-tools";
import { registerNamespaceTools } from "./namespace-tools";
import { answer, dataOf, Refused } from "./replies";
import { effectiveAnnotations, selectTools } from "./select-tools";

const READ_ONLY = { readOnlyHint: true, openWorldHint: false };

const selection = {
  namespace_uuid: z.string().uuid(),
  server_uuid: z
    .string()
    .uuid()
    .optional()
    .describe("Only this server's tools"),
  name_includes: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .optional()
    .describe("Only tools whose name contains this text, whatever the case"),
  access: NamespaceToolAccessEnum.optional().describe(
    "By what the server declares: read_only, not_read_only (includes tools that declare nothing) or destructive",
  ),
};

/** `ownerId` is the administrator the request acts as. */
export function buildAdminMcpServer(
  caller: AdminCaller,
  ownerId: string,
): McpServer {
  const server = new McpServer(
    { name: "relay-admin", version: "1.0.0" },
    {
      instructions:
        "Administration of this MCP gateway. A namespace groups servers and can include other namespaces, whose servers it then serves too; an endpoint serves one namespace to clients. Every served tool costs context in each client: list_namespaces gives the weight in characters (about 4 per token). Before set_tools_status, call list_tools with the same filters to see what will change.",
    },
  );

  server.registerTool(
    "list_servers",
    {
      description: "The MCP servers of the gateway and their state.",
      annotations: READ_ONLY,
    },
    () =>
      answer(async () => ({
        servers: dataOf(await caller.mcpServers.list()).map((s) => ({
          uuid: s.uuid,
          name: s.name,
          description: s.description,
          type: s.type,
          visibility: s.user_id === null ? "public" : "private",
          error_status: s.error_status,
          last_connect_failure_at: s.last_connect_failure?.at,
          credentials_refused: s.credentials_refused,
          set_aside_at: s.set_aside_at,
        })),
      })),
  );

  server.registerTool(
    "list_namespaces",
    {
      description:
        "The namespaces, the ones each includes, the number of tools each serves and their weight in characters, in total and per server. endpoints: what a client loads when it connects, less than served_chars when the endpoint lists its tools lean. inherited: true marks a server that comes only from an included namespace.",
      annotations: READ_ONLY,
    },
    () =>
      answer(async () => {
        const [namespaces, weights] = await Promise.all([
          caller.namespaces.list().then(dataOf),
          caller.namespaces.listWeights().then(dataOf),
        ]);
        const weightOf = new Map(weights.map((w) => [w.namespaceUuid, w]));
        const links = await Promise.all(
          namespaces.map((n) =>
            caller.namespaces
              .getIncludes({ namespaceUuid: n.uuid })
              .then(dataOf),
          ),
        );
        return {
          namespaces: namespaces.map((n, index) => {
            const weight = weightOf.get(n.uuid);
            const { includes, inheritedServers } = links[index];
            const inherited = new Set(
              inheritedServers.map((server) => server.serverUuid),
            );
            return {
              uuid: n.uuid,
              name: n.name,
              description: n.description,
              visibility: n.user_id === null ? "public" : "private",
              includes,
              tool_policy: n.tool_policy,
              tools: weight?.tools,
              served_tools: weight?.servedTools,
              served_chars: weight?.servedChars,
              endpoints: weight?.endpoints.map((e) => ({
                name: e.endpointName,
                tool_listing: e.lean ? "lean" : "full",
                listed_tools: e.listedTools,
                listed_chars: e.listedChars,
              })),
              servers: weight?.servers.map((s) => ({
                uuid: s.serverUuid,
                name: s.serverName,
                inherited: inherited.has(s.serverUuid) || undefined,
                tools: s.tools,
                served_tools: s.servedTools,
                served_chars: s.servedChars,
              })),
            };
          }),
        };
      }),
  );

  server.registerTool(
    "list_endpoints",
    {
      description:
        "The endpoints clients connect to, the namespace each one serves, how it authenticates and what it presents to clients (see set_endpoint_presentation).",
      annotations: READ_ONLY,
    },
    () =>
      answer(async () => {
        const [endpoints, settings] = await Promise.all([
          caller.endpoints.list().then(dataOf),
          caller.endpointPresentation.list().then(dataOf),
        ]);
        const settingsOf = new Map(settings.map((s) => [s.endpoint_uuid, s]));
        return {
          endpoints: endpoints.map((e) => ({
            uuid: e.uuid,
            name: e.name,
            description: e.description,
            namespace: { uuid: e.namespace.uuid, name: e.namespace.name },
            api_key_auth: e.enable_api_key_auth,
            oauth: e.enable_oauth,
            presentation: presentationReply(settingsOf.get(e.uuid)),
          })),
        };
      }),
  );

  server.registerTool(
    "list_tools",
    {
      description:
        "The tools of a namespace with their status and what their server declares about them. Filters combine. has_setting: false marks a tool nobody has set in this namespace: it follows the tool policy, and set_tools_status can switch it off but not on.",
      inputSchema: {
        ...selection,
        status: ToolStatusEnum.optional(),
        offset: z.number().int().min(0).default(0),
        limit: z.number().int().min(1).max(500).default(100),
      },
      annotations: READ_ONLY,
    },
    ({ namespace_uuid, status, offset, limit, ...filters }) =>
      answer(async () => {
        const all = await mountedTools(
          caller,
          namespace_uuid,
          filters.server_uuid,
        );
        const selected = selectTools(all, filters)
          .filter((tool) => !status || tool.status === status)
          .sort(
            (a, b) =>
              a.serverName.localeCompare(b.serverName) ||
              a.name.localeCompare(b.name),
          );
        return {
          total: selected.length,
          active: selected.filter((t) => t.status === "ACTIVE").length,
          tools: selected.slice(offset, offset + limit).map((tool) => {
            const declared = effectiveAnnotations(tool);
            return {
              uuid: tool.uuid,
              server: tool.serverName,
              name: tool.name,
              shown_as: tool.overrideName ?? undefined,
              status: tool.status,
              has_setting: tool.hasSetting,
              read_only: declared.readOnlyHint,
              destructive: declared.destructiveHint,
            };
          }),
        };
      }),
  );

  server.registerTool(
    "set_tools_status",
    {
      description:
        "Switch tools of a namespace on (ACTIVE) or off (INACTIVE) for every client of its endpoints. Applies to the tools all the given filters select; to reach the whole namespace pass every_tool. The change is audited with the reason and is undone by the opposite call.",
      inputSchema: {
        ...selection,
        tool_uuids: z.array(z.string().uuid()).min(1).max(1000).optional(),
        every_tool: z
          .literal(true)
          .optional()
          .describe("Required when no filter is given"),
        status: ToolStatusEnum,
        reason: z.string().min(1).max(500).describe("Why, for the audit log"),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    (input) =>
      answer(async () => {
        const filtered =
          input.tool_uuids ??
          input.server_uuid ??
          input.name_includes ??
          input.access;
        if (!filtered && !input.every_tool) {
          throw new Refused(
            "No filter was given. Pass every_tool: true to change the whole namespace.",
          );
        }
        if (filtered && input.every_tool) {
          throw new Refused("Pass either filters or every_tool, not both.");
        }
        const reply = await caller.namespaces.bulkUpdateToolStatus({
          namespaceUuid: input.namespace_uuid,
          status: input.status,
          toolUuids: input.tool_uuids,
          serverUuid: input.server_uuid,
          nameIncludes: input.name_includes,
          access: input.access,
          // Read from the raw input by the procedure base, not by its schema.
          ...{ reason: input.reason },
        });
        if (!reply.success) throw new Refused(reply.message);
        return { matched: reply.matched, changed: reply.changed };
      }),
  );

  registerNamespaceTools(server, caller, ownerId);
  registerEndpointTools(server, caller);
  return server;
}
