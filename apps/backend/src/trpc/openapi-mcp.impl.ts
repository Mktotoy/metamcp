/**
 * OpenAPI to MCP builder: preview a document's operations, then create or
 * change an ordinary STREAMABLE_HTTP server row pointing at this backend's
 * `/openapi-mcp/<id>/mcp` route, through the regular `mcpServers.create` and
 * `update` (same audit, same name and owner rules, bearer encrypted at rest).
 */
import { randomBytes, randomUUID } from "node:crypto";

import type { AuditActor } from "@repo/trpc";
import {
  CreateMcpServerResponseSchema,
  CreateOpenApiServerRequestSchema,
  GetOpenApiServerRequestSchema,
  GetOpenApiServerResponseSchema,
  PreviewOpenApiRequestSchema,
  PreviewOpenApiResponseSchema,
  UpdateMcpServerResponseSchema,
  UpdateOpenApiServerRequestSchema,
} from "@repo/zod-types";
import { TRPCError } from "@trpc/server";
import { z } from "zod";

import { mcpServersRepository } from "@/db/repositories";
import { ClientSafeError, clientSafeMessage } from "@/lib/client-safe-error";
import { describeDbError } from "@/lib/db-error-summary";
import { toUpstreamAuth } from "@/lib/openapi-mcp/auth";
import { loadSpec } from "@/lib/openapi-mcp/build";
import { configFromEnv, configToEnv } from "@/lib/openapi-mcp/config";
import { summarize } from "@/lib/openapi-mcp/operations";
import type { CompiledTool } from "@/lib/openapi-mcp/types";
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

const newBearer = () => randomBytes(32).toString("base64url");

const hasText = (v?: string) => !!v?.trim();

function pick(tools: CompiledTool[], names: string[]): CompiledTool[] {
  const wanted = new Set(names);
  const picked = tools.filter((t) => wanted.has(t.name));
  // Fewer means the document changed since it was previewed: say so rather
  // than save a server that silently lacks a chosen operation.
  if (picked.length !== wanted.size) {
    throw new ClientSafeError(
      "Some chosen operations are no longer in the document: read it again",
    );
  }
  return picked;
}

/** The row and its configuration, if it is one the caller may administer. */
async function findOpenApiServer(uuid: string, userId: string) {
  const server = await mcpServersRepository.findByUuid(uuid);
  const cfg = server ? configFromEnv(server.env) : null;
  if (!server || !cfg || (server.user_id && server.user_id !== userId)) {
    throw new ClientSafeError("OpenAPI server not found");
  }
  return { server, cfg };
}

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
        auth: spec.auth,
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
      const tools = pick(spec.tools, input.operations);
      const id = randomUUID();
      const env = configToEnv({
        id,
        baseUrl: input.baseUrl,
        specUrl: input.specUrl?.trim() || undefined,
        tools,
        auth: input.auth ? toUpstreamAuth(input.auth) : undefined,
      });
      return await mcpServersImplementations.create(
        {
          name: input.name,
          description: input.description || `${spec.title} (OpenAPI)`,
          type: "STREAMABLE_HTTP",
          url: `${internalBase()}/openapi-mcp/${id}/mcp`,
          bearerToken: newBearer(),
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

  getOpenApi: async (
    input: z.infer<typeof GetOpenApiServerRequestSchema>,
    userId: string,
  ): Promise<z.infer<typeof GetOpenApiServerResponseSchema>> => {
    try {
      const { cfg } = await findOpenApiServer(input.uuid, userId);
      return {
        success: true as const,
        baseUrl: cfg.baseUrl,
        specUrl: cfg.specUrl,
        auth: cfg.auth
          ? { kind: cfg.auth.kind ?? cfg.auth.in, name: cfg.auth.name }
          : undefined,
        operations: summarize(cfg.tools),
      };
    } catch (error) {
      logger.warn("OpenAPI server read refused:", describeDbError(error));
      return { success: false as const, message: clientSafeMessage(error) };
    }
  },

  updateFromOpenApi: async (
    input: z.infer<typeof UpdateOpenApiServerRequestSchema>,
    userId: string,
    actor: AuditActor,
  ): Promise<z.infer<typeof UpdateMcpServerResponseSchema>> => {
    try {
      const { server, cfg } = await findOpenApiServer(input.uuid, userId);
      const reread = hasText(input.specUrl) || hasText(input.specText);
      // As for any server: a stored credential does not follow to a new
      // address unless the admin gives it again or removes it.
      const moved =
        new URL(input.baseUrl).origin !== new URL(cfg.baseUrl).origin;
      if (moved && cfg.auth && input.auth === undefined) {
        throw new ClientSafeError(
          "The base URL is on another host: enter the API credential again, or remove it",
        );
      }
      const available = reread ? (await loadSpec(input)).tools : cfg.tools;
      const env = configToEnv({
        ...cfg,
        baseUrl: input.baseUrl,
        specUrl: reread ? input.specUrl?.trim() || undefined : cfg.specUrl,
        tools: pick(available, input.operations),
        auth:
          input.auth === undefined
            ? cfg.auth
            : input.auth
              ? toUpstreamAuth(input.auth)
              : undefined,
      });
      return await mcpServersImplementations.update(
        {
          uuid: server.uuid,
          name: server.name,
          type: "STREAMABLE_HTTP",
          url: server.url ?? undefined,
          env,
          // A new bearer makes the update retire the pooled connections, so
          // clients list the new tools instead of the ones they had.
          bearerToken: newBearer(),
        },
        userId,
        actor,
      );
    } catch (error) {
      if (error instanceof TRPCError) throw error;
      logger.error("OpenAPI server update failed:", describeDbError(error));
      return { success: false as const, message: clientSafeMessage(error) };
    }
  },
};
