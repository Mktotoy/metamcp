/**
 * OpenAPI to MCP builder: preview a document's operations, then create an
 * ordinary STREAMABLE_HTTP server row pointing at this backend's
 * `/openapi-mcp/<id>/mcp` route, through the regular `mcpServers.create`
 * (same audit, same name rules, bearer encrypted at rest).
 */
import { randomBytes, randomUUID } from "node:crypto";

import type { AuditActor } from "@repo/trpc";
import {
  CreateMcpServerResponseSchema,
  CreateOpenApiServerRequestSchema,
  PreviewOpenApiRequestSchema,
  PreviewOpenApiResponseSchema,
} from "@repo/zod-types";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { clientSafeMessage } from "@/lib/client-safe-error";
import { describeDbError } from "@/lib/db-error-summary";
import { loadSpec } from "@/lib/openapi-mcp/build";
import { configToEnv, sealSecret } from "@/lib/openapi-mcp/config";
import { summarize } from "@/lib/openapi-mcp/operations";
import logger from "@/utils/logger";

import { mcpServersImplementations } from "./mcp-servers.impl";

// Where the gateway's pool reaches its own backend. 127.0.0.2 rather than
// 127.0.0.1/localhost: TRANSFORM_LOCALHOST_TO_DOCKER_INTERNAL rewrites those
// two to host.docker.internal, which is not this container.
const internalBase = () =>
  (process.env.OPENAPI_MCP_INTERNAL_BASE || "http://127.0.0.2:12009").replace(
    /\/$/,
    "",
  );

export const openApiMcpImplementations = {
  previewOpenApi: async (
    input: z.infer<typeof PreviewOpenApiRequestSchema>,
  ): Promise<z.infer<typeof PreviewOpenApiResponseSchema>> => {
    try {
      const spec = await loadSpec(input);
      return {
        success: true as const,
        title: spec.title,
        baseUrl: spec.baseUrl,
        operations: summarize(spec.tools),
      };
    } catch (error) {
      logger.warn("OpenAPI preview refused:", describeDbError(error));
      return { success: false as const, message: clientSafeMessage(error) };
    }
  },

  createFromOpenApi: async (
    input: z.infer<typeof CreateOpenApiServerRequestSchema>,
    userId: string,
    actor: AuditActor,
  ): Promise<z.infer<typeof CreateMcpServerResponseSchema>> => {
    try {
      const spec = await loadSpec(input);
      const wanted = new Set(input.operations);
      const tools = spec.tools.filter((t) => wanted.has(t.name));
      if (tools.length === 0) {
        return {
          success: false as const,
          message: "None of the chosen operations exists",
        };
      }
      const id = randomUUID();
      const env = configToEnv({
        id,
        baseUrl: input.baseUrl,
        tools,
        auth: input.auth
          ? { ...input.auth, value: sealSecret(input.auth.value) }
          : undefined,
      });
      return await mcpServersImplementations.create(
        {
          name: input.name,
          description:
            input.description ||
            `${spec.title} (OpenAPI, ${tools.length} tools)`,
          type: "STREAMABLE_HTTP",
          url: `${internalBase()}/openapi-mcp/${id}/mcp`,
          bearerToken: randomBytes(32).toString("base64url"),
          env,
          user_id: input.privateToMe ? userId : null,
        },
        userId,
        actor,
      );
    } catch (error) {
      // A coded refusal (taken name, change budget) reaches the caller as is.
      if (error instanceof TRPCError) throw error;
      logger.error("OpenAPI server creation failed:", describeDbError(error));
      return { success: false as const, message: clientSafeMessage(error) };
    }
  },
};
