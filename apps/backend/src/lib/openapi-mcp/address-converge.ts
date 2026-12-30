/** Moves the stored addresses of OpenAPI servers to the port in use. */
import { sql } from "drizzle-orm";

import { db } from "@/db";
import { mcpServersTable } from "@/db/schema";
import logger from "@/utils/logger";

import { FORMER_BASE, internalBase } from "./internal-address";

/**
 * Point the rows written with the former default at the current address. Run at
 * boot, before the pool opens its first connection.
 */
export async function convergeOpenApiAddresses(): Promise<void> {
  const base = internalBase();
  if (base === FORMER_BASE) return;
  const from = `${FORMER_BASE}/openapi-mcp/`;
  const moved = await db
    .update(mcpServersTable)
    .set({
      url: sql`${`${base}/openapi-mcp/`} || substr(${mcpServersTable.url}, ${from.length + 1}::int)`,
    })
    .where(sql`starts_with(${mcpServersTable.url}, ${from})`)
    .returning({ uuid: mcpServersTable.uuid });
  if (moved.length > 0) {
    logger.info(`OpenAPI servers moved to ${base}: ${moved.length}`);
  }
}
