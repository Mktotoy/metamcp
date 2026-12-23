import type {
  NamespaceToolAccess,
  NamespaceToolBulkStatusUpdate,
} from "@repo/zod-types";
import { and, eq, inArray, type SQL, sql } from "drizzle-orm";

import { db } from "../index";
import {
  namespaceServerMappingsTable,
  namespaceToolMappingsTable,
  toolsTable,
} from "../schema";
import type { DbExecutor } from "./db-executor";
import {
  type AffectedNamespace,
  lockIncludeFamily,
  reconcileInheritedMounts,
} from "./namespace-includes.repo";

/** Rows of one INSERT, well under Postgres's limit of 65535 parameters. */
const INSERT_CHUNK = 1000;

export interface BulkToolStatusResult {
  /** Tools the filters selected. */
  matched: number;
  /** Tools whose status was different before. */
  changed: number;
  /** The servers of the tools that changed. */
  serverUuids: string[];
  affected: AffectedNamespace[];
}

/** A tool's own annotations with this namespace's overrides on top. */
const annotation = (key: string): SQL =>
  sql`(COALESCE(${toolsTable.annotations}, '{}'::jsonb) || COALESCE(${namespaceToolMappingsTable.override_annotations}, '{}'::jsonb))->>${key}`;

const ACCESS_FILTER: Record<NamespaceToolAccess, SQL> = {
  read_only: sql`${annotation("readOnlyHint")} = 'true'`,
  not_read_only: sql`${annotation("readOnlyHint")} IS DISTINCT FROM 'true'`,
  destructive: sql`${annotation("destructiveHint")} = 'true'`,
};

export class NamespaceToolBulkRepository {
  /**
   * Set the status of every tool of a namespace that the filters select
   * (together; none selects every tool), as settings made by hand: they no
   * longer follow the included namespaces.
   *
   * A tool with no row is served under `allow_all`, so switching it off writes
   * one. Switching on never writes a row: a tool nobody has listed here yet
   * does not join an allowlist through a filter.
   */
  async setStatus(
    input: NamespaceToolBulkStatusUpdate,
    executor?: DbExecutor,
  ): Promise<BulkToolStatusResult> {
    return await (executor ?? db).transaction(async (tx) => {
      const { edges, ancestors } = await lockIncludeFamily(
        tx,
        input.namespaceUuid,
      );
      const name = input.nameIncludes?.trim();
      const selected = await tx
        .select({
          tool: toolsTable.uuid,
          server: toolsTable.mcp_server_uuid,
          row: namespaceToolMappingsTable.uuid,
          status: namespaceToolMappingsTable.status,
        })
        .from(toolsTable)
        .innerJoin(
          namespaceServerMappingsTable,
          and(
            eq(
              namespaceServerMappingsTable.mcp_server_uuid,
              toolsTable.mcp_server_uuid,
            ),
            eq(
              namespaceServerMappingsTable.namespace_uuid,
              input.namespaceUuid,
            ),
          ),
        )
        .leftJoin(
          namespaceToolMappingsTable,
          and(
            eq(namespaceToolMappingsTable.tool_uuid, toolsTable.uuid),
            eq(namespaceToolMappingsTable.namespace_uuid, input.namespaceUuid),
          ),
        )
        .where(
          and(
            input.toolUuids
              ? inArray(toolsTable.uuid, input.toolUuids)
              : undefined,
            input.serverUuid
              ? eq(toolsTable.mcp_server_uuid, input.serverUuid)
              : undefined,
            name
              ? sql`${toolsTable.name} ILIKE ${`%${name.replace(/[\\%_]/g, "\\$&")}%`}`
              : undefined,
            input.access ? ACCESS_FILTER[input.access] : undefined,
          ),
        );

      const rows = selected.flatMap((tool) => (tool.row ? [tool.row] : []));
      const missing =
        input.status === "INACTIVE" ? selected.filter((tool) => !tool.row) : [];
      if (rows.length > 0) {
        await tx
          .update(namespaceToolMappingsTable)
          .set({ status: input.status, inherited: false })
          .where(inArray(namespaceToolMappingsTable.uuid, rows));
      }
      for (let i = 0; i < missing.length; i += INSERT_CHUNK) {
        await tx.insert(namespaceToolMappingsTable).values(
          missing.slice(i, i + INSERT_CHUNK).map((tool) => ({
            namespace_uuid: input.namespaceUuid,
            tool_uuid: tool.tool,
            mcp_server_uuid: tool.server,
            status: input.status,
          })),
        );
      }

      const changed = [
        ...selected.filter((tool) => tool.row && tool.status !== input.status),
        ...missing,
      ];
      const affected =
        changed.length > 0
          ? await reconcileInheritedMounts(tx, edges, ancestors, "person")
          : [];
      return {
        matched: rows.length + missing.length,
        changed: changed.length,
        serverUuids: [...new Set(changed.map((tool) => tool.server))].sort(),
        affected,
      };
    });
  }
}

export const namespaceToolBulkRepository = new NamespaceToolBulkRepository();
