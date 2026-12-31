import type { AuditActor } from "@repo/trpc";
import type {
  SetMcpServerAsideRequestSchema,
  SetMcpServerAsideResponseSchema,
} from "@repo/zod-types";
import type { z } from "zod";

import { clientSafeMessage } from "@/lib/client-safe-error";
import { describeDbError } from "@/lib/db-error-summary";
import logger from "@/utils/logger";

import {
  mcpServersRepository,
  namespaceMappingsRepository,
} from "../db/repositories";
import { emitAdminEvent } from "../lib/audit/admin-event";
import { closeInspectorSessionsForServer } from "../lib/metamcp/inspector-sessions";
import { mcpServerPool } from "../lib/metamcp/mcp-server-pool";
import { clearOverrideCache } from "../lib/metamcp/metamcp-middleware/tool-overrides.functional";
import { metaMcpServerPool } from "../lib/metamcp/metamcp-server-pool";
import { notifyNamespaceMountChange } from "../lib/metamcp/namespace-mount-events";
import { refusedCredentials } from "../lib/metamcp/refused-credentials";
import { serverErrorTracker } from "../lib/metamcp/server-error-tracker";
import { convertDbServerToParams } from "../lib/metamcp/utils";

export const mcpServerAsideImplementations = {
  /**
   * Set a server aside, or put it back in service. The column is what
   * enforces it (fetch-metamcp, namespace-server-lookup, the pool's connect
   * gate); the rest here makes live connections and clients follow at once.
   */
  setAside: async (
    { uuid, aside }: z.infer<typeof SetMcpServerAsideRequestSchema>,
    userId: string,
    actor: AuditActor,
  ): Promise<z.infer<typeof SetMcpServerAsideResponseSchema>> => {
    try {
      const server = await mcpServersRepository.setAside(uuid, aside, userId);
      if (!server) return { success: false, message: "MCP server not found" };

      emitAdminEvent(actor, {
        action: aside ? "mcpserver.set_aside" : "mcpserver.put_back",
        target_type: "mcp_server",
        target_id: uuid,
        detail: { name: server.name },
      });

      serverErrorTracker.resetServerAttempts(uuid);
      if (aside) {
        await closeInspectorSessionsForServer(uuid);
        await mcpServerPool.cleanupIdleSession(uuid);
        await mcpServerPool.invalidateServerConnection("<set-aside>", uuid);
        // What was last known of it no longer matters, and must not be the
        // first thing shown when it comes back.
        refusedCredentials.clear(uuid);
      } else {
        // Warmed in the background, so its real state shows without a call.
        const params = await convertDbServerToParams(server);
        if (params) {
          mcpServerPool
            .ensureIdleSessionForNewServer(uuid, params)
            .catch((error) =>
              logger.error(
                `Could not warm server ${uuid}:`,
                describeDbError(error),
              ),
            );
        }
      }

      const namespaces =
        await namespaceMappingsRepository.findNamespacesByServerUuid(uuid);
      for (const namespaceUuid of namespaces) {
        clearOverrideCache(namespaceUuid);
        notifyNamespaceMountChange(namespaceUuid, uuid);
      }
      if (namespaces.length > 0) {
        Promise.all([
          metaMcpServerPool.invalidateIdleServers(namespaces),
          metaMcpServerPool.invalidateOpenApiSessions(namespaces),
        ]).catch((error) =>
          logger.error(
            `Error refreshing the namespaces of server ${uuid}:`,
            describeDbError(error),
          ),
        );
      }
      return { success: true };
    } catch (error) {
      logger.error("Error setting a server aside:", describeDbError(error));
      return { success: false, message: clientSafeMessage(error) };
    }
  },
};
