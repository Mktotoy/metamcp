/**
 * The tool of the administration MCP server that serves a namespace at an
 * address of its own. The endpoint is private to the administrator: publishing
 * one to everyone stays an act in the admin UI, and no API key is created.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { AdminCaller } from "./mounted-tools";
import { answer, dataOf } from "./replies";

export function registerEndpointTools(
  server: McpServer,
  caller: AdminCaller,
): void {
  server.registerTool(
    "create_endpoint",
    {
      description:
        "Serve a namespace at its own URL, for MCP clients to connect to. The endpoint is private to you and needs at least one of oauth and api_key_auth. No API key is created.",
      inputSchema: {
        name: z
          .string()
          .max(100)
          .regex(/^[a-zA-Z0-9_-]+$/)
          .describe("Part of the URL: letters, digits, - and _"),
        namespace_uuid: z.string().uuid(),
        description: z.string().trim().max(2000).optional(),
        oauth: z.boolean().default(true),
        api_key_auth: z.boolean().default(true),
        reason: z.string().min(1).max(500).describe("Why, for the audit log"),
      },
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
    },
    (input) =>
      answer(async () => {
        const created = dataOf(
          await caller.endpoints.create({
            name: input.name,
            description: input.description,
            namespaceUuid: input.namespace_uuid,
            enableOauth: input.oauth,
            enableApiKeyAuth: input.api_key_auth,
            enableClientMaxRate: false,
            // Read from the raw input by the procedure base, not by its schema.
            ...{ reason: input.reason },
          }),
        );
        return {
          uuid: created.uuid,
          name: created.name,
          url: `${process.env.APP_URL ?? ""}/metamcp/${created.name}/mcp`,
        };
      }),
  );
}
