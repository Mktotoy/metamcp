/**
 * Find the server row an `/openapi-mcp/<id>/mcp` request is for, by the
 * OPENAPI_ID kept in its env.
 */
import { sql } from "drizzle-orm";

import { db } from "@/db";
import { mcpServersTable } from "@/db/schema";

import { ENV_ID } from "./config";

export async function findOpenApiServerRow(id: string) {
  const rows = await db
    .select()
    .from(mcpServersTable)
    .where(sql`${mcpServersTable.env}->>${ENV_ID} = ${id}`)
    .limit(2);
  return rows.length === 1 ? rows[0] : undefined;
}
