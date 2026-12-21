/**
 * An MCP server (low-level SDK `Server`) exposing one OpenAPI configuration's
 * compiled tools. Built per request by the route: it is stateless and cheap.
 */
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import type { FetchLike } from "@modelcontextprotocol/sdk/shared/transport.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";

import { executeTool } from "./execute";
import type { OpenApiServerConfig } from "./types";

export function buildOpenApiMcpServer(
  cfg: OpenApiServerConfig,
  fetchImpl: FetchLike,
  name: string,
): Server {
  const server = new Server(
    { name: `openapi-${name}`, version: "1.0.0" },
    { capabilities: { tools: {} } },
  );
  const byName = new Map(cfg.tools.map((t) => [t.name, t]));

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: cfg.tools.map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema as { type: "object" },
    })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const tool = byName.get(request.params.name);
    if (!tool) {
      return {
        content: [
          { type: "text", text: `Unknown tool: ${request.params.name}` },
        ],
        isError: true,
      };
    }
    return executeTool(cfg, tool, request.params.arguments ?? {}, fetchImpl);
  });

  return server;
}
