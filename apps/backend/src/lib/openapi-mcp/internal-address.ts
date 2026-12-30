/**
 * The address the gateway's own pool calls for a server built from an OpenAPI
 * document. It is stored in the server's row, like any server's address.
 */
import type { RequestHandler } from "express";

import { listenPort } from "@/lib/front-door";

// 127.0.0.2 rather than 127.0.0.1 or localhost:
// TRANSFORM_LOCALHOST_TO_DOCKER_INTERNAL rewrites those two to
// host.docker.internal, which is not this container.
const LOOPBACK = "http://127.0.0.2";

/** The default until the gateway served everything on one port. */
export const FORMER_BASE = `${LOOPBACK}:12009`;

export function internalBase(env: NodeJS.ProcessEnv = process.env): string {
  return (
    env.OPENAPI_MCP_INTERNAL_BASE || `${LOOPBACK}:${listenPort(env)}`
  ).replace(/\/$/, "");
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
