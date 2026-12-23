-- Tool settings that follow an included namespace.
--
-- WHAT THIS ADDS. "inherited" on "namespace_tool_mappings": the row's status
-- comes from the namespaces this one includes and keeps following them. A
-- status set by hand here clears the flag and is never overwritten. It has an
-- effect on inherited mounts only (0049); a direct mount's rows keep their own
-- settings. db/repositories/namespace-tool-inheritance keeps the rows in step.
--
-- BACKFILL. Until now a tool row was copied once, when the server arrived. A
-- row of an inherited mount is marked inherited when nothing says a person
-- chose it: its status is the one the included namespaces give today, and the
-- audit log holds no tool change for it. Every other row is taken as set by
-- hand. No status changes here.
--
-- ADDITIVE. The flag defaults to false. An image that predates this migration
-- ignores it, so rolling the application back needs no schema change.
--
-- No GRANT: the table's privileges cover the new column.
--
-- Idempotent per fork convention. Journal "when" exceeds 0050's.
ALTER TABLE "namespace_tool_mappings"
  ADD COLUMN IF NOT EXISTS "inherited" boolean NOT NULL DEFAULT false;
--> statement-breakpoint
UPDATE "namespace_tool_mappings" r
SET "inherited" = true
FROM "namespace_server_mappings" m, "namespaces" p
WHERE m."namespace_uuid" = r."namespace_uuid"
  AND m."mcp_server_uuid" = r."mcp_server_uuid"
  AND m."inherited"
  AND p."uuid" = r."namespace_uuid"
  AND NOT r."inherited"
  AND (r."status" = 'ACTIVE') = (
    p."tool_policy" = 'allow_all'
    AND NOT EXISTS (
      SELECT 1
      FROM "namespace_includes" i
      JOIN "namespaces" c ON c."uuid" = i."child_namespace_uuid"
      JOIN "namespace_server_mappings" cm
        ON cm."namespace_uuid" = c."uuid"
       AND cm."mcp_server_uuid" = r."mcp_server_uuid"
      LEFT JOIN "namespace_tool_mappings" cr
        ON cr."namespace_uuid" = c."uuid"
       AND cr."tool_uuid" = r."tool_uuid"
      WHERE i."parent_namespace_uuid" = r."namespace_uuid"
        AND CASE WHEN cr."uuid" IS NULL THEN c."tool_policy" <> 'allow_all'
                 ELSE cr."status" <> 'ACTIVE' END
    )
  )
  AND NOT EXISTS (
    SELECT 1
    FROM "audit_log" a
    WHERE a."target_id" = r."namespace_uuid"::text
      AND ((a."action" = 'namespace.tool_status'
            AND a."detail"->>'tool_uuid' = r."tool_uuid"::text)
        OR a."action" = 'namespace.tool_status_bulk')
  );
