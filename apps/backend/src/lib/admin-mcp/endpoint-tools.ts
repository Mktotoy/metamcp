/**
 * The tools of the administration MCP server for endpoints: serve a namespace
 * at an address of its own, and choose what an endpoint presents to clients. The endpoint is private to the administrator: publishing
 * one to everyone stays an act in the admin UI, and no API key is created.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import {
  ENDPOINT_INSTRUCTIONS_MAX,
  ENDPOINT_TITLE_MAX,
  type EndpointPresentation,
  FAVORITE_COUNT_MAX,
  PINNED_TOOLS_MAX,
  ToolListingModeSchema,
  UpdateEndpointPresentationRequestSchema,
} from "@repo/zod-types";
import { z } from "zod";

import type { AdminCaller } from "./mounted-tools";
import { answer, dataOf, Refused } from "./replies";

/** What an endpoint presents to clients, as the tools name it. */
export const presentationReply = (settings?: EndpointPresentation) => ({
  title: settings?.title ?? null,
  instructions: settings?.instructions ?? null,
  tool_listing: settings?.tool_listing ?? "full",
  pinned_tools: settings?.pinned_tools ?? [],
  most_used_count: settings?.favorite_count ?? 0,
});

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

  server.registerTool(
    "set_endpoint_presentation",
    {
      description:
        "Choose what an endpoint presents to clients: a title, instructions its models read, and how it lists its tools. full gives a client every tool at once. lean gives four tools to search, describe and call the others, plus the pinned and the most used ones; every tool stays callable. What is not given stays as it is (see list_endpoints). Pinned and most used tools only show in a lean list. Applies to sessions started afterwards.",
      inputSchema: {
        endpoint_uuid: z.string().uuid(),
        title: z
          .string()
          .optional()
          .describe(
            `One line, ${ENDPOINT_TITLE_MAX} characters at most; an empty text removes it`,
          ),
        instructions: z
          .string()
          .optional()
          .describe(
            `What models are told when they connect, ${ENDPOINT_INSTRUCTIONS_MAX} characters at most; an empty text removes it. Kept in the audit log: nothing secret`,
          ),
        tool_listing: ToolListingModeSchema.optional(),
        pinned_tools: z
          .array(z.string())
          .max(PINNED_TOOLS_MAX)
          .optional()
          .describe(
            "Always listed, as <server>__<tool>. Replaces the current pins; an empty list removes them",
          ),
        include_most_used: z
          .boolean()
          .optional()
          .describe(
            `Also list the ${FAVORITE_COUNT_MAX} most used tools, ranked once a day; false lists none`,
          ),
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
        const { reason, include_most_used, ...given } = input;
        const change = UpdateEndpointPresentationRequestSchema.safeParse({
          ...given,
          favorite_count:
            include_most_used === undefined
              ? undefined
              : include_most_used
                ? FAVORITE_COUNT_MAX
                : 0,
        });
        if (!change.success) {
          const [{ path, message }] = change.error.issues;
          throw new Refused(`${path.join(".")}: ${message}`);
        }
        const { endpoint_uuid: _, ...settings } = change.data;
        if (Object.values(settings).every((value) => value === undefined)) {
          throw new Refused("Nothing to change was given");
        }
        const saved = dataOf(
          await caller.endpointPresentation.update({
            ...change.data,
            // Read from the raw input by the procedure base, not by its schema.
            ...{ reason },
          }),
        );
        return { uuid: saved.endpoint_uuid, ...presentationReply(saved) };
      }),
  );
}
