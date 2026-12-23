import type { AppRouter } from "@repo/trpc";
import type { NamespaceTool, Tool } from "@repo/zod-types";

import { dataOf } from "./replies";

export type AdminCaller = ReturnType<AppRouter["createCaller"]>["frontend"];

export type MountedTool = NamespaceTool & { hasSetting: boolean };

/**
 * Every tool of the servers a namespace mounts, which is what the bulk write
 * selects from. `namespaces.getTools` alone returns only the tools that have a
 * row in the namespace, and a server's tools have none until someone opens the
 * namespace; those follow its tool policy.
 */
export async function mountedTools(
  caller: AdminCaller,
  namespaceUuid: string,
  serverUuid?: string,
): Promise<MountedTool[]> {
  const [namespace, settings] = await Promise.all([
    caller.namespaces.get({ uuid: namespaceUuid }).then(dataOf),
    caller.namespaces.getTools({ namespaceUuid }).then(dataOf),
  ]);
  const settingOf = new Map(settings.map((tool) => [tool.uuid, tool]));
  const unset = namespace.tool_policy === "allowlist" ? "INACTIVE" : "ACTIVE";
  const servers = namespace.servers.filter(
    (server) => !serverUuid || server.uuid === serverUuid,
  );
  const perServer = await Promise.all(
    servers.map(async (server) => {
      const tools = dataOf<Tool[]>(
        await caller.tools.getByMcpServerUuid({ mcpServerUuid: server.uuid }),
      );
      return tools.map((tool): MountedTool => {
        const setting = settingOf.get(tool.uuid);
        return setting
          ? { ...setting, hasSetting: true }
          : {
              ...tool,
              serverName: server.name,
              serverUuid: server.uuid,
              status: unset,
              hasSetting: false,
            };
      });
    }),
  );
  return perServer.flat();
}
