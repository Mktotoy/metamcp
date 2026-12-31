/**
 * tRPC implementations of the server-side upstream OAuth procedures
 * (startAuthorization, completeAuthorization, status). See lib/oauth-upstream.
 */
import {
  CompleteUpstreamAuthorizationRequestSchema,
  CompleteUpstreamAuthorizationResponseSchema,
  StartUpstreamAuthorizationRequestSchema,
  StartUpstreamAuthorizationResponseSchema,
  UpstreamOAuthReauthNeededResponseSchema,
  UpstreamOAuthStatusRequestSchema,
  UpstreamOAuthStatusResponseSchema,
} from "@repo/zod-types";
import { z } from "zod";

import { clientSafeMessage } from "@/lib/client-safe-error";
import { describeDbError } from "@/lib/db-error-summary";
import { mcpServerPool } from "@/lib/metamcp/mcp-server-pool";
import { asUpstreamOAuthError } from "@/lib/oauth-upstream/errors";
import {
  completeUpstreamAuthorization,
  parseCallback,
} from "@/lib/oauth-upstream/flow-complete";
import { startUpstreamAuthorization } from "@/lib/oauth-upstream/flow-start";
import type {
  StoredClientInformation,
  StoredTokens,
} from "@/lib/oauth-upstream/meta";
import logger from "@/utils/logger";

import {
  mcpServersRepository,
  oauthSessionsRepository,
} from "../db/repositories";

async function refusal(
  uuid: string,
  userId: string,
): Promise<string | undefined> {
  const server = await mcpServersRepository.findByUuid(uuid);
  if (!server) return "MCP server not found";
  if (server.user_id && server.user_id !== userId) {
    return "Access denied: You can only use servers you own or public servers";
  }
  return undefined;
}

export const upstreamOAuthImplementations = {
  reauthNeeded: async (
    userId: string,
  ): Promise<z.infer<typeof UpstreamOAuthReauthNeededResponseSchema>> => {
    const uuids = await oauthSessionsRepository.listNeedingReauth();
    const visible: string[] = [];
    for (const uuid of uuids) {
      if (!(await refusal(uuid, userId))) visible.push(uuid);
    }
    return { mcp_server_uuids: visible };
  },

  startAuthorization: async (
    input: z.infer<typeof StartUpstreamAuthorizationRequestSchema>,
    userId: string,
  ): Promise<z.infer<typeof StartUpstreamAuthorizationResponseSchema>> => {
    try {
      const refused = await refusal(input.mcp_server_uuid, userId);
      if (refused) return { success: false as const, error: refused };
      const result = await startUpstreamAuthorization(
        input.mcp_server_uuid,
        userId,
        { freshRegistration: input.fresh_registration === true },
      );
      return { success: true as const, ...result };
    } catch (error) {
      logger.error("Upstream OAuth start failed:", describeDbError(error));
      return {
        success: false as const,
        error: clientSafeMessage(asUpstreamOAuthError(error)),
      };
    }
  },

  completeAuthorization: async (
    input: z.infer<typeof CompleteUpstreamAuthorizationRequestSchema>,
    userId: string,
  ): Promise<z.infer<typeof CompleteUpstreamAuthorizationResponseSchema>> => {
    try {
      const { code, state } = parseCallback(input.callback);
      const { mcpServerUuid } = await completeUpstreamAuthorization(
        code,
        state,
        userId,
      );
      // A connection made before the sign-in never carries the new token:
      // drop them, which also tells connected clients to list again.
      await mcpServerPool
        .invalidateServerConnection("<upstream-sign-in>", mcpServerUuid)
        .catch((error) =>
          logger.error(
            `Could not drop the old connections of server ${mcpServerUuid} after its sign-in:`,
            describeDbError(error),
          ),
        );
      return { success: true as const, mcp_server_uuid: mcpServerUuid };
    } catch (error) {
      logger.error("Upstream OAuth completion failed:", describeDbError(error));
      return {
        success: false as const,
        error: clientSafeMessage(asUpstreamOAuthError(error)),
      };
    }
  },

  status: async (
    input: z.infer<typeof UpstreamOAuthStatusRequestSchema>,
    userId: string,
  ): Promise<z.infer<typeof UpstreamOAuthStatusResponseSchema>> => {
    const empty = {
      authorized: false,
      needs_reauth: false,
      loopback: false,
      pending: false,
      expires_at: null,
      has_refresh_token: false,
    };
    if (await refusal(input.mcp_server_uuid, userId)) return empty;
    const session = await oauthSessionsRepository.findByMcpServerUuid(
      input.mcp_server_uuid,
    );
    if (!session) return empty;
    const tokens = session.tokens as StoredTokens | null;
    const meta = (session.client_information as StoredClientInformation | null)
      ?.metamcp;
    const obtained = meta?.obtained_at ?? session.updated_at.getTime();
    return {
      authorized: Boolean(tokens?.access_token),
      needs_reauth: Boolean(meta?.needs_reauth),
      loopback: Boolean(meta?.loopback),
      pending: Boolean(meta?.pending),
      expires_at: tokens?.expires_in
        ? obtained + tokens.expires_in * 1000
        : null,
      has_refresh_token: Boolean(tokens?.refresh_token),
    };
  },
};
