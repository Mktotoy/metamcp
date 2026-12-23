import { type SQL, sql } from "drizzle-orm";

import type { DbTransaction } from "./db-executor";

/**
 * Tool statuses that follow the included namespaces (migration 0051).
 *
 * A tool row flagged `inherited`, on an inherited mount, takes the status the
 * included namespaces give the tool: withheld when any of them that mounts the
 * server withholds it (an INACTIVE row, or no row under an allowlist), served
 * otherwise. A status set by hand here clears the flag, so it is never
 * overwritten. Rows of a direct mount are never touched.
 *
 * A namespace that is itself an allowlist follows in one direction only: a
 * tool withheld below is withheld here, but one served below waits for an
 * administrator to allow it here.
 */

/** Each tool of an inherited mount, and whether an included namespace withholds it. */
function offeredTools(namespaceUuid: string, children: readonly string[]): SQL {
  const childList = sql.join(
    children.map((uuid) => sql`${uuid}::uuid`),
    sql`, `,
  );
  return sql`
    SELECT t.uuid AS tool_uuid, t.mcp_server_uuid,
           bool_or(CASE WHEN r.uuid IS NULL THEN c.tool_policy <> 'allow_all'
                        ELSE r.status <> 'ACTIVE' END) AS withheld
    FROM namespace_server_mappings m
    JOIN tools t ON t.mcp_server_uuid = m.mcp_server_uuid
    JOIN namespace_server_mappings cm
      ON cm.mcp_server_uuid = m.mcp_server_uuid
     AND cm.namespace_uuid IN (${childList})
    JOIN namespaces c ON c.uuid = cm.namespace_uuid
    LEFT JOIN namespace_tool_mappings r
      ON r.namespace_uuid = c.uuid AND r.tool_uuid = t.uuid
    WHERE m.namespace_uuid = ${namespaceUuid} AND m.inherited
    GROUP BY t.uuid, t.mcp_server_uuid`;
}

/**
 * Bring the inherited tool rows of one namespace in step with the namespaces
 * it includes. Call it under `lockIncludeFamily`, after its mounts are in step.
 *
 * @returns the servers that had a tool change status
 */
export async function reconcileInheritedTools(
  tx: DbTransaction,
  namespaceUuid: string,
  toolPolicy: string,
  children: readonly string[],
): Promise<string[]> {
  if (children.length === 0) return [];
  const offered = offeredTools(namespaceUuid, children);
  const allowAll = toolPolicy === "allow_all";

  const updated = await tx.execute<{ server: string }>(sql`
    WITH offered AS (${offered})
    UPDATE namespace_tool_mappings r
    SET status = (CASE WHEN o.withheld THEN 'INACTIVE' ELSE 'ACTIVE' END)::mcp_server_status
    FROM offered o
    WHERE r.namespace_uuid = ${namespaceUuid}
      AND r.tool_uuid = o.tool_uuid
      AND r.inherited
      AND ((o.withheld AND r.status = 'ACTIVE')
        OR (${allowAll} AND NOT o.withheld AND r.status <> 'ACTIVE'))
    RETURNING r.mcp_server_uuid AS server`);

  // A tool with no row is served under allow_all, so one that is withheld
  // below needs a row to be withheld here. Under an allowlist it already is.
  const inserted = allowAll
    ? await tx.execute<{ server: string }>(sql`
        WITH offered AS (${offered})
        INSERT INTO namespace_tool_mappings
          (namespace_uuid, tool_uuid, mcp_server_uuid, status, inherited)
        SELECT ${namespaceUuid}::uuid, o.tool_uuid, o.mcp_server_uuid,
               'INACTIVE'::mcp_server_status, true
        FROM offered o
        WHERE o.withheld
        ON CONFLICT (namespace_uuid, tool_uuid) DO NOTHING
        RETURNING mcp_server_uuid AS server`)
    : { rows: [] };

  return [
    ...new Set([...updated.rows, ...inserted.rows].map((row) => row.server)),
  ].sort();
}
