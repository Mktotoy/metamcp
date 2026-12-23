import { eq, sql } from "drizzle-orm";

import { db } from "../index";
import { endpointSkillsTable } from "../schema";

/**
 * Per-endpoint skills rows (migration 0052). No row means off. Not in the
 * repositories barrel, for the reason given in `endpoint-presentation.repo`.
 */
export interface EndpointSkillsRow {
  endpoint_uuid: string;
  enabled: boolean;
  directory: string | null;
  updated_at: Date;
}

export class EndpointSkillsRepository {
  async findByEndpointUuid(
    endpointUuid: string,
  ): Promise<EndpointSkillsRow | undefined> {
    const [row] = await db
      .select()
      .from(endpointSkillsTable)
      .where(eq(endpointSkillsTable.endpoint_uuid, endpointUuid))
      .limit(1);
    return row;
  }

  async upsert(
    input: Omit<EndpointSkillsRow, "updated_at">,
  ): Promise<EndpointSkillsRow> {
    const settings = { enabled: input.enabled, directory: input.directory };
    const [row] = await db
      .insert(endpointSkillsTable)
      .values({ endpoint_uuid: input.endpoint_uuid, ...settings })
      .onConflictDoUpdate({
        target: endpointSkillsTable.endpoint_uuid,
        set: { ...settings, updated_at: sql`now()` },
      })
      .returning();
    return row;
  }
}

export const endpointSkillsRepository = new EndpointSkillsRepository();
