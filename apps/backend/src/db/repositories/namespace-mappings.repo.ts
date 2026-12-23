import {
  NamespaceServerStatusUpdate,
  NamespaceToolOverridesUpdate,
  NamespaceToolPolicy,
  NamespaceToolStatusUpdate,
} from "@repo/zod-types";
import { and, eq, sql } from "drizzle-orm";

import { ClientSafeError } from "@/lib/client-safe-error";

import { db } from "../index";
import {
  namespaceServerMappingsTable,
  namespacesTable,
  namespaceToolMappingsTable,
} from "../schema";
import type { DbExecutor } from "./db-executor";
import {
  lockIncludeFamily,
  reconcileInheritedMounts,
} from "./namespace-includes.repo";
import type { WriteCaller } from "./write-caller";

export class NamespaceMappingsRepository {
  /**
   * Switch one mount, and carry the change to the namespaces that include this
   * one (returned as `affected`). A mount that is off because every included
   * namespace has it off cannot be switched on here; switching it off keeps it
   * off when an included namespace switches it back on.
   */
  async updateServerStatus(input: NamespaceServerStatusUpdate) {
    return await db.transaction(async (tx) => {
      const { edges, ancestors } = await lockIncludeFamily(
        tx,
        input.namespaceUuid,
      );
      const match = and(
        eq(namespaceServerMappingsTable.namespace_uuid, input.namespaceUuid),
        eq(namespaceServerMappingsTable.mcp_server_uuid, input.serverUuid),
      );
      const [current] = await tx
        .select({ inherited_off: namespaceServerMappingsTable.inherited_off })
        .from(namespaceServerMappingsTable)
        .where(match)
        .for("update");
      if (current?.inherited_off && input.status === "ACTIVE") {
        throw new ClientSafeError(
          "This server is off in the included namespace that brings it. Switch it on there first.",
        );
      }
      const [updatedMapping] = await tx
        .update(namespaceServerMappingsTable)
        .set({ status: input.status, inherited_off: false })
        .where(match)
        .returning();
      if (!updatedMapping) return undefined;

      const affected = await reconcileInheritedMounts(
        tx,
        edges,
        ancestors,
        "person",
      );
      return { ...updatedMapping, affected };
    });
  }

  async updateToolStatus(
    input: NamespaceToolStatusUpdate,
    // The caller's transaction when it holds one (an admin-plane write records
    // its audit row in the same transaction). Omitted, the pool is used.
    executor?: DbExecutor,
  ) {
    return (await this.updateToolStatusReportingPrevious(input, executor))
      ?.mapping;
  }

  /**
   * Set a tool's status and report the status it had, read FOR UPDATE in the
   * same transaction (a savepoint of the caller's when it holds one), so an
   * audit row can carry the before-state of exactly the write it describes.
   */
  async updateToolStatusReportingPrevious(
    input: NamespaceToolStatusUpdate,
    executor?: DbExecutor,
  ) {
    return await (executor ?? db).transaction(async (tx) => {
      const match = and(
        eq(namespaceToolMappingsTable.namespace_uuid, input.namespaceUuid),
        eq(namespaceToolMappingsTable.tool_uuid, input.toolUuid),
        eq(namespaceToolMappingsTable.mcp_server_uuid, input.serverUuid),
      );
      const [previous] = await tx
        .select({ status: namespaceToolMappingsTable.status })
        .from(namespaceToolMappingsTable)
        .where(match)
        .for("update");
      if (!previous) return undefined;
      const [mapping] = await tx
        .update(namespaceToolMappingsTable)
        .set({ status: input.status })
        .where(match)
        .returning();
      return mapping
        ? { mapping, previousStatus: previous.status as string }
        : undefined;
    });
  }

  /**
   * Set the status of every mapping of a namespace whose tool matches the
   * filters, in one UPDATE. Returns how many rows changed. The tool filters
   * read the tools table (name, annotations), so a tool added later is judged
   * on the annotations it was stored with.
   */
  async bulkSetToolStatus(
    input: {
      namespaceUuid: string;
      status: string;
      serverUuid?: string;
      nameIncludes?: string;
      readOnlyOnly?: boolean;
      destructiveOnly?: boolean;
    },
    executor?: DbExecutor,
  ): Promise<number> {
    const conditions = [
      sql`${namespaceToolMappingsTable.namespace_uuid} = ${input.namespaceUuid}`,
    ];
    if (input.serverUuid) {
      conditions.push(
        sql`${namespaceToolMappingsTable.mcp_server_uuid} = ${input.serverUuid}`,
      );
    }
    if (input.nameIncludes) {
      const pattern = `%${input.nameIncludes.replace(/[\\%_]/g, "\\$&")}%`;
      conditions.push(
        sql`${namespaceToolMappingsTable.tool_uuid} IN (SELECT uuid FROM tools WHERE name ILIKE ${pattern})`,
      );
    }
    if (input.readOnlyOnly) {
      conditions.push(
        sql`${namespaceToolMappingsTable.tool_uuid} IN (SELECT uuid FROM tools WHERE annotations->>'readOnlyHint' = 'true')`,
      );
    }
    if (input.destructiveOnly) {
      conditions.push(
        sql`${namespaceToolMappingsTable.tool_uuid} IN (SELECT uuid FROM tools WHERE annotations->>'destructiveHint' = 'true')`,
      );
    }
    const rows = await (executor ?? db)
      .update(namespaceToolMappingsTable)
      .set({ status: input.status as "ACTIVE" | "INACTIVE" })
      .where(sql.join(conditions, sql` AND `))
      .returning({ uuid: namespaceToolMappingsTable.uuid });
    return rows.length;
  }

  async updateToolOverrides(input: NamespaceToolOverridesUpdate) {
    const [updatedMapping] = await db
      .update(namespaceToolMappingsTable)
      .set({
        override_name: input.overrideName,
        override_title: input.overrideTitle,
        override_description: input.overrideDescription,
        override_annotations: input.overrideAnnotations,
      })
      .where(
        and(
          eq(namespaceToolMappingsTable.namespace_uuid, input.namespaceUuid),
          eq(namespaceToolMappingsTable.tool_uuid, input.toolUuid),
          eq(namespaceToolMappingsTable.mcp_server_uuid, input.serverUuid),
        ),
      )
      .returning();

    return updatedMapping;
  }

  async findServerMapping(namespaceUuid: string, serverUuid: string) {
    const [mapping] = await db
      .select()
      .from(namespaceServerMappingsTable)
      .where(
        and(
          eq(namespaceServerMappingsTable.namespace_uuid, namespaceUuid),
          eq(namespaceServerMappingsTable.mcp_server_uuid, serverUuid),
        ),
      );

    return mapping;
  }

  /**
   * Find all namespace UUIDs that use a specific MCP server
   */
  async findNamespacesByServerUuid(serverUuid: string): Promise<string[]> {
    const mappings = await db
      .select({
        namespace_uuid: namespaceServerMappingsTable.namespace_uuid,
      })
      .from(namespaceServerMappingsTable)
      .where(eq(namespaceServerMappingsTable.mcp_server_uuid, serverUuid));

    return mappings.map((mapping) => mapping.namespace_uuid);
  }

  /**
   * Get all existing tool mappings for a namespace
   */
  async findToolMappingsByNamespace(namespaceUuid: string) {
    const mappings = await db
      .select()
      .from(namespaceToolMappingsTable)
      .where(eq(namespaceToolMappingsTable.namespace_uuid, namespaceUuid));

    return mappings;
  }

  async findToolMapping(
    namespaceUuid: string,
    toolUuid: string,
    serverUuid: string,
  ) {
    const [mapping] = await db
      .select()
      .from(namespaceToolMappingsTable)
      .where(
        and(
          eq(namespaceToolMappingsTable.namespace_uuid, namespaceUuid),
          eq(namespaceToolMappingsTable.tool_uuid, toolUuid),
          eq(namespaceToolMappingsTable.mcp_server_uuid, serverUuid),
        ),
      );

    return mapping;
  }

  /**
   * Bulk upsert namespace tool mappings for a namespace
   * Used when refreshing tools from MetaMCP connection
   *
   * What a write may do depends on the namespace's tool policy (migration
   * 0040), because the caller (refreshTools) sends every tool it saw as ACTIVE:
   *
   *   allow_all   unchanged: a new row takes the requested status (ACTIVE by
   *               default) and an existing row is set to it, so a refresh
   *               still switches an INACTIVE row back on. Kept as it was so
   *               the policy's arrival changes nothing for existing
   *               namespaces; a tool with no row is served there anyway.
   *   allowlist   a new row is created INACTIVE whatever status was asked
   *               for, and an existing row keeps its status. A refresh only
   *               records which tools exist; it never decides which are
   *               served. Without this, the provisioning refresh the
   *               platform's admin CLI runs would allowlist every tool it was
   *               sent, which is the default-allow behaviour the policy exists
   *               to remove. A tool joins the allowlist through
   *               updateToolStatus, an admin-gated, audited act.
   *
   * The policy is read FOR SHARE inside the same transaction as the write, and
   * setToolPolicy's UPDATE conflicts with that lock, so a flip and a refresh
   * serialize: the write never applies one policy's rule after the other
   * policy has taken effect.
   *
   * `caller` is who the refresh is made for. For an admin-plane key the policy
   * table above is cut down to its second half under BOTH policies: a row that
   * already exists is never touched (each keeps its status, however the
   * refresh was asked), and only rows that did not exist are
   * inserted, with the status the policy gives a new row. The result then
   * holds exactly the rows this call created. For a person nothing changes.
   *
   * @returns the written rows (a person: every upserted row; an admin-plane
   *   key: only the rows it inserted) and the policy the write followed
   *   (undefined when nothing was written)
   */
  async bulkUpsertNamespaceToolMappings(
    input: {
      namespaceUuid: string;
      toolMappings: Array<{
        toolUuid: string;
        serverUuid: string;
        status?: "ACTIVE" | "INACTIVE";
      }>;
    },
    caller: WriteCaller,
    // The caller's transaction when it holds one; the inner transaction is then
    // a savepoint of it and the share lock on the namespace row is held until
    // the outer transaction ends.
    executor?: DbExecutor,
  ): Promise<{
    mappings: Array<typeof namespaceToolMappingsTable.$inferSelect>;
    toolPolicy: NamespaceToolPolicy | undefined;
  }> {
    if (!input.toolMappings || input.toolMappings.length === 0) {
      return { mappings: [], toolPolicy: undefined };
    }

    return await (executor ?? db).transaction(async (tx) => {
      const [namespace] = await tx
        .select({ tool_policy: namespacesTable.tool_policy })
        .from(namespacesTable)
        .where(eq(namespacesTable.uuid, input.namespaceUuid))
        .for("share");

      if (!namespace) {
        throw new Error(`Namespace ${input.namespaceUuid} not found`);
      }

      // Anything other than 'allow_all' is treated as an allowlist, the
      // stricter reading, matching the filter middleware.
      const allowAll = namespace.tool_policy === "allow_all";

      const mappingsToInsert = input.toolMappings.map((mapping) => ({
        namespace_uuid: input.namespaceUuid,
        tool_uuid: mapping.toolUuid,
        mcp_server_uuid: mapping.serverUuid,
        status: allowAll
          ? ((mapping.status || "ACTIVE") as "ACTIVE" | "INACTIVE")
          : ("INACTIVE" as const),
      }));

      const target = [
        namespaceToolMappingsTable.namespace_uuid,
        namespaceToolMappingsTable.tool_uuid,
      ];
      const insert = tx
        .insert(namespaceToolMappingsTable)
        .values(mappingsToInsert);

      // An admin-plane key only inserts rows that are not there; a person's
      // refresh upserts: insert new ones and, on an existing row, update the
      // status only under allow_all (see the policy table above).
      const mappings =
        caller === "admin_plane"
          ? await insert.onConflictDoNothing({ target }).returning()
          : await insert
              .onConflictDoUpdate({
                target,
                set: allowAll
                  ? {
                      status: sql`excluded.status`,
                      mcp_server_uuid: sql`excluded.mcp_server_uuid`,
                    }
                  : { mcp_server_uuid: sql`excluded.mcp_server_uuid` },
              })
              .returning();

      return { mappings, toolPolicy: namespace.tool_policy };
    });
  }
}

export const namespaceMappingsRepository = new NamespaceMappingsRepository();
