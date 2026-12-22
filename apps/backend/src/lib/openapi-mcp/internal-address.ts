/**
 * The address the gateway's own pool calls for a server built from an OpenAPI
 * document. It is stored in the server's row, like any server's address.
 */
import { sql } from "drizzle-orm";
import type { RequestHandler } from "express";

import { db } from "@/db";
import { mcpServersTable } from "@/db/schema";
import { listenPort } from "@/lib/front-door";
import logger from "@/utils/logger";

// 127.0.0.2 rather than 127.0.0.1 or localhost:
// TRANSFORM_LOCALHOST_TO_DOCKER_INTERNAL rewrites those two to
// host.docker.internal, which is not this container.
const LOOPBACK = "http://127.0.0.2";

/** The default until the gateway served everything on one port. */
const FORMER_BASE = `${LOOPBACK}:12009`;

export function internalBase(env: NodeJS.ProcessEnv = process.env): string {
  return (
    env.OPENAPI_MCP_INTERNAL_BASE || `${LOOPBACK}:${listenPort(env)}`
  ).replace(/\/$/, "");
}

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

const isLoopback = (address: string | undefined) =>
  address === "::1" || /^(::ffff:)?127\./.test(address ?? "");

/**
 * Only the gateway itself has a reason to call `/openapi-mcp`, so on the public
 * port anyone else gets the answer of a path that does not exist. An install
 * that names another internal address keeps the bearer token as the only gate.
 */
export const internalCallersOnly: RequestHandler = (req, res, next) => {
  if (
    process.env.OPENAPI_MCP_INTERNAL_BASE ||
    isLoopback(req.socket.remoteAddress)
  ) {
    return next();
  }
  res.status(404).end();
};
