import type { AuditActor, ServerDetailLevel } from "@repo/trpc";
import type {
  McpServerIconsResponse,
  SetMcpServerIconSiteRequestSchema,
} from "@repo/zod-types";
import type { z } from "zod";

import { mcpServersRepository } from "../db/repositories";
import { emitAdminEvent } from "../lib/audit/admin-event";
import { clampAuditText } from "../lib/audit/audit-emitter";
import { iconCache } from "../lib/service-icons/icon-cache";
import { readIconSites, saveIconSite } from "../lib/service-icons/icon-sites";
import { serverIconSources } from "../lib/service-icons/icon-sources";
import { serverIdentity } from "../lib/service-icons/server-identity";

/** The icons of the servers page, apart from the servers themselves. */
export const mcpServerIconImplementations = {
  icons: async (
    userId: string,
    detail: ServerDetailLevel,
  ): Promise<McpServerIconsResponse> => {
    const [servers, sites] = await Promise.all([
      mcpServersRepository.findAllAccessibleToUser(userId),
      readIconSites(),
    ]);
    const found = iconCache.read(
      new Map(
        servers.map(({ uuid, url }) => [
          uuid,
          serverIconSources({
            url,
            chosenSite: sites[uuid],
            identity: serverIdentity(uuid),
          }),
        ]),
      ),
    );
    const visible = new Set(servers.map(({ uuid }) => uuid));
    return {
      ...found,
      // A chosen site can be an internal address, which only an administrator
      // is shown (see McpServersSerializer).
      sites:
        detail === "full"
          ? Object.fromEntries(
              Object.entries(sites).filter(([uuid]) => visible.has(uuid)),
            )
          : {},
    };
  },

  setIconSite: async (
    { uuid, site }: z.infer<typeof SetMcpServerIconSiteRequestSchema>,
    userId: string,
    actor: AuditActor,
  ): Promise<{ success: boolean; message?: string }> => {
    const servers = await mcpServersRepository.findAll();
    const server = servers.find((item) => item.uuid === uuid);
    if (!server || (server.user_id && server.user_id !== userId)) {
      return { success: false, message: "MCP server not found" };
    }
    await saveIconSite(uuid, site, new Set(servers.map((item) => item.uuid)));
    emitAdminEvent(actor, {
      action: "mcpserver.icon_site.set",
      target_type: "mcp_server",
      target_id: uuid,
      detail: { site: clampAuditText(site, 512) },
    });
    return { success: true };
  },
};
