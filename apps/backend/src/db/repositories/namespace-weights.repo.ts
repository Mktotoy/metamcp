import type { NamespaceWeight } from "@repo/zod-types";
import { sql } from "drizzle-orm";

import { db } from "../index";

type WeightRow = {
  namespace_uuid: string;
  server_uuid: string | null;
  server_name: string | null;
  tools: number;
  served_tools: number;
  served_chars: number;
};

/**
 * What each namespace serves, weighed from the stored catalog in one query.
 *
 * "Served" follows the tool filter (filter-tools.functional): the mount is
 * ACTIVE and the tool's row is ACTIVE, or the tool has no row and the
 * namespace is `allow_all`. A tool its server stopped listing (`last_seen_at`
 * older than the server's newest) is left out: no client receives it.
 *
 * The 58 characters are the JSON a definition carries around its values:
 * {"name":"<server>__","description":"","inputSchema":} and the comma.
 */
export class NamespaceWeightsRepository {
  async listAccessibleToUser(userId: string): Promise<NamespaceWeight[]> {
    const result = await db.execute<WeightRow>(sql`
      WITH catalog AS (
        SELECT t.*, max(t.last_seen_at) OVER (PARTITION BY t.mcp_server_uuid) AS newest
        FROM tools t
      )
      SELECT
        n.uuid AS namespace_uuid,
        s.uuid AS server_uuid,
        s.name AS server_name,
        count(c.uuid)::int AS tools,
        count(c.uuid) FILTER (WHERE v.served)::int AS served_tools,
        coalesce(sum(v.chars) FILTER (WHERE v.served), 0)::int AS served_chars
      FROM namespaces n
      LEFT JOIN namespace_server_mappings m ON m.namespace_uuid = n.uuid
      LEFT JOIN mcp_servers s ON s.uuid = m.mcp_server_uuid
      LEFT JOIN catalog c
        ON c.mcp_server_uuid = s.uuid
        AND (c.last_seen_at IS NULL OR c.last_seen_at = c.newest)
      LEFT JOIN namespace_tool_mappings r
        ON r.namespace_uuid = n.uuid AND r.tool_uuid = c.uuid
      LEFT JOIN LATERAL (
        SELECT
          m.status = 'ACTIVE' AND CASE
            WHEN r.uuid IS NULL THEN n.tool_policy = 'allow_all'
            ELSE r.status = 'ACTIVE'
          END AS served,
          58 + length(s.name)
            + length(coalesce(r.override_name, c.name))
            + length(coalesce(r.override_description, c.description, ''))
            + length(c.tool_schema::text)
            + coalesce(length(coalesce(r.override_annotations, c.annotations)::text), 0)
            AS chars
      ) v ON c.uuid IS NOT NULL
      WHERE n.user_id IS NULL OR n.user_id = ${userId}
      GROUP BY n.uuid, s.uuid, s.name
      ORDER BY n.uuid, served_chars DESC, s.name
    `);

    const byNamespace = new Map<string, NamespaceWeight>();
    for (const row of result.rows) {
      const weight = byNamespace.get(row.namespace_uuid) ?? {
        namespaceUuid: row.namespace_uuid,
        tools: 0,
        servedTools: 0,
        servedChars: 0,
        servers: [],
      };
      byNamespace.set(row.namespace_uuid, weight);
      if (row.server_uuid === null || row.server_name === null) continue;
      weight.tools += row.tools;
      weight.servedTools += row.served_tools;
      weight.servedChars += row.served_chars;
      weight.servers.push({
        serverUuid: row.server_uuid,
        serverName: row.server_name,
        tools: row.tools,
        servedTools: row.served_tools,
        servedChars: row.served_chars,
      });
    }
    return [...byNamespace.values()];
  }
}

export const namespaceWeightsRepository = new NamespaceWeightsRepository();
