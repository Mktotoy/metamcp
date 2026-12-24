/**
 * The tools of the administration MCP server that arrange servers into
 * namespaces: create one, change its name or servers, choose the namespaces
 * it includes. None deletes a namespace, and none changes who owns one.
 */
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import type { AdminCaller } from "./mounted-tools";
import { answer, dataOf, Refused } from "./replies";

const name = z
  .string()
  .max(200)
  .regex(
    /^[a-zA-Z0-9_-]+$/,
    "A namespace name takes unaccented letters, digits, - and _ only",
  )
  .describe("Unaccented letters, digits, - and _ only");
const description = z.string().trim().max(2000);
const uuids = z.array(z.string().uuid()).max(100);
const reason = z.string().min(1).max(500).describe("Why, for the audit log");

/** The servers a namespace mounts itself, and those only an include brings. */
async function mountsOf(caller: AdminCaller, namespaceUuid: string) {
  const [namespace, links] = await Promise.all([
    caller.namespaces.get({ uuid: namespaceUuid }).then(dataOf),
    caller.namespaces.getIncludes({ namespaceUuid }).then(dataOf),
  ]);
  const inherited = new Set(links.inheritedServers.map((s) => s.serverUuid));
  const direct = namespace.servers
    .map((server) => server.uuid)
    .filter((uuid) => !inherited.has(uuid));
  return { namespace, direct, includes: links.includes };
}

export function registerNamespaceTools(
  server: McpServer,
  caller: AdminCaller,
  ownerId: string,
): void {
  server.registerTool(
    "create_namespace",
    {
      description:
        "Create a namespace over the given servers. Private to you by default; a public one accepts public servers only. No client reaches it until an endpoint serves it or a served namespace includes it.",
      inputSchema: {
        name,
        description: description.optional(),
        server_uuids: uuids.default([]),
        visibility: z.enum(["private", "public"]).default("private"),
        reason,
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
        const taken = dataOf(await caller.namespaces.list()).some(
          (n) => n.name.toLowerCase() === input.name.toLowerCase(),
        );
        if (taken) {
          throw new Refused(`A namespace named "${input.name}" already exists`);
        }
        const created = dataOf(
          await caller.namespaces.create({
            name: input.name,
            description: input.description,
            mcpServerUuids: input.server_uuids,
            user_id: input.visibility === "private" ? ownerId : null,
            // Read from the raw input by the procedure base, not by its schema.
            ...{ reason: input.reason },
          }),
        );
        return { uuid: created.uuid, name: created.name };
      }),
  );

  server.registerTool(
    "update_namespace",
    {
      description:
        "Rename or describe a namespace, add servers to it or take servers out. What is not given stays as it is. A server that comes from an included namespace is taken out there, or with set_namespace_includes. Reaches every client of the endpoints that serve this namespace or one that includes it.",
      inputSchema: {
        namespace_uuid: z.string().uuid(),
        name: name.optional(),
        description: description.optional(),
        add_server_uuids: uuids.default([]),
        remove_server_uuids: uuids.default([]),
        reason,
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
        const add = input.add_server_uuids.map((uuid) => uuid.toLowerCase());
        const remove = new Set(
          input.remove_server_uuids.map((uuid) => uuid.toLowerCase()),
        );
        const servers = add.length + remove.size > 0;
        if (
          !servers &&
          input.name === undefined &&
          input.description === undefined
        ) {
          throw new Refused("Nothing to change was given");
        }
        if (add.some((uuid) => remove.has(uuid))) {
          throw new Refused("A server is both added and removed");
        }
        const { namespace, direct } = await mountsOf(
          caller,
          input.namespace_uuid,
        );
        const inherited = namespace.servers.find(
          (s) => remove.has(s.uuid) && !direct.includes(s.uuid),
        );
        if (inherited) {
          throw new Refused(
            `Server "${inherited.name}" comes from an included namespace: take it out there`,
          );
        }
        const updated = dataOf(
          await caller.namespaces.update({
            uuid: namespace.uuid,
            name: input.name ?? namespace.name,
            description: input.description,
            // The list replaces the direct mounts, so it is sent only to change it.
            mcpServerUuids: servers
              ? [...new Set([...direct, ...add])].filter((u) => !remove.has(u))
              : undefined,
            ...{ reason: input.reason },
          }),
        );
        const after = await mountsOf(caller, updated.uuid);
        return {
          uuid: updated.uuid,
          name: updated.name,
          servers: after.namespace.servers.map((s) => s.name).sort(),
        };
      }),
  );

  server.registerTool(
    "set_namespace_includes",
    {
      description:
        "Set exactly which namespaces a namespace includes: it serves their servers too and follows their changes. The list replaces the current one (see list_namespaces); an empty list removes every include. Reaches every client of the endpoints that serve it.",
      inputSchema: {
        namespace_uuid: z.string().uuid(),
        included_namespace_uuids: uuids,
        reason,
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
        const reply = await caller.namespaces.setIncludes({
          namespaceUuid: input.namespace_uuid,
          includedNamespaceUuids: input.included_namespace_uuids,
          ...{ reason: input.reason },
        });
        if (!reply.success) throw new Refused(reply.message);
        const { namespace, includes } = await mountsOf(
          caller,
          input.namespace_uuid,
        );
        return {
          includes,
          servers: namespace.servers.map((s) => s.name).sort(),
        };
      }),
  );
}
