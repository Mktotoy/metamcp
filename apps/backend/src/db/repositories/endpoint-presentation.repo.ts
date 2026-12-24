import type { ToolListingMode } from "@repo/zod-types";
import { and, eq, isNull, or, sql } from "drizzle-orm";

import { db } from "../index";
import {
  endpointPresentationTable,
  endpointsTable,
  toolCallAuditTable,
} from "../schema";
import type { DbExecutor } from "./db-executor";

/**
 * Per-endpoint presentation rows (migration 0044), one per endpoint and only
 * while something is non-default.
 *
 * NOT in the repositories barrel (`./index`), deliberately: the gateway's
 * session path reaches this repository through a lazy import inside a
 * try/catch (`endpoint-presentation-resolver`), so suites that load the routers
 * with the database mocked keep a database-free module graph. Import it
 * directly, the way `access-groups.repo` is imported.
 *
 * WHICH POOL: the main pool. A failed read here is survivable (the session is
 * served with the default presentation), but a write is an administrator's
 * act, and neither is telemetry that should shed load with the bounded audit
 * pool.
 */

export interface EndpointPresentationRow {
  endpoint_uuid: string;
  title: string | null;
  instructions: string | null;
  tool_listing: ToolListingMode;
  omit_output_schemas: boolean;
  favorite_count: number;
  pinned_tools: string[];
  updated_at: Date;
}

export interface UpsertEndpointPresentationInput {
  endpoint_uuid: string;
  title: string | null;
  instructions: string | null;
  tool_listing: ToolListingMode;
  omit_output_schemas: boolean;
  favorite_count: number;
  pinned_tools: string[];
}

export class EndpointPresentationRepository {
  async findByEndpointUuid(
    endpointUuid: string,
  ): Promise<EndpointPresentationRow | undefined> {
    const [row] = await db
      .select()
      .from(endpointPresentationTable)
      .where(eq(endpointPresentationTable.endpoint_uuid, endpointUuid))
      .limit(1);
    return row;
  }

  /** The rows of the endpoints a user can act on: public ones and their own. */
  async findAccessibleToUser(
    userId: string,
  ): Promise<EndpointPresentationRow[]> {
    const rows = await db
      .select({ row: endpointPresentationTable })
      .from(endpointPresentationTable)
      .innerJoin(
        endpointsTable,
        eq(endpointsTable.uuid, endpointPresentationTable.endpoint_uuid),
      )
      .where(
        or(isNull(endpointsTable.user_id), eq(endpointsTable.user_id, userId)),
      );
    return rows.map(({ row }) => row);
  }

  /**
   * Insert, or replace every setting of the existing row. `updated_at` is set
   * by the database clock on both paths, so it records when the row last
   * changed even if two administrators save at once (last write wins).
   */
  async upsert(
    input: UpsertEndpointPresentationInput,
    executor?: DbExecutor,
  ): Promise<EndpointPresentationRow> {
    const [row] = await (executor ?? db)
      .insert(endpointPresentationTable)
      .values({
        endpoint_uuid: input.endpoint_uuid,
        title: input.title,
        instructions: input.instructions,
        tool_listing: input.tool_listing,
        omit_output_schemas: input.omit_output_schemas,
        favorite_count: input.favorite_count,
        pinned_tools: input.pinned_tools,
      })
      .onConflictDoUpdate({
        target: endpointPresentationTable.endpoint_uuid,
        set: {
          title: input.title,
          instructions: input.instructions,
          tool_listing: input.tool_listing,
          omit_output_schemas: input.omit_output_schemas,
          favorite_count: input.favorite_count,
          pinned_tools: input.pinned_tools,
          updated_at: sql`now()`,
        },
      })
      .returning();
    return row;
  }

  /**
   * The most used tools of the endpoint's namespace, best first, as
   * `<server>__<tool>`. A successful call counts 1 and halves every 14 days.
   * Only calls made before today (UTC) count, so the order holds for a whole
   * day and sessions started that day list the same tools.
   */
  async mostUsedTools(endpointUuid: string, limit: number): Promise<string[]> {
    const today = sql`date_trunc('day', now(), 'UTC')`;
    const age = sql`extract(epoch FROM ${today} - ${toolCallAuditTable.called_at})`;
    const rows = await db
      .select({
        server: toolCallAuditTable.server_name,
        tool: toolCallAuditTable.tool_name,
      })
      .from(toolCallAuditTable)
      .innerJoin(
        endpointsTable,
        // The audit column is text.
        sql`${endpointsTable.namespace_uuid}::text = ${toolCallAuditTable.namespace_uuid}`,
      )
      .where(
        and(
          eq(endpointsTable.uuid, endpointUuid),
          eq(toolCallAuditTable.success, true),
          sql`${toolCallAuditTable.called_at} >= ${today} - interval '60 days'`,
          sql`${toolCallAuditTable.called_at} < ${today}`,
        ),
      )
      .groupBy(toolCallAuditTable.server_name, toolCallAuditTable.tool_name)
      .orderBy(
        sql`sum(power(0.5, ${age} / (14 * 86400))) DESC`,
        toolCallAuditTable.server_name,
        toolCallAuditTable.tool_name,
      )
      .limit(limit);
    return rows.map((row) => `${row.server}__${row.tool}`);
  }

  /** Whether a row existed. Deleting an absent row is not an error. */
  async deleteByEndpointUuid(
    endpointUuid: string,
    executor?: DbExecutor,
  ): Promise<boolean> {
    const deleted = await (executor ?? db)
      .delete(endpointPresentationTable)
      .where(eq(endpointPresentationTable.endpoint_uuid, endpointUuid))
      .returning({ endpoint_uuid: endpointPresentationTable.endpoint_uuid });
    return deleted.length > 0;
  }
}

export const endpointPresentationRepository =
  new EndpointPresentationRepository();
