import { type McpServer, McpServerErrorStatusEnum } from "@repo/zod-types";

/** The states the servers page filters by, in the order it shows them. */
export const SERVER_HEALTH = ["ok", "reconnect", "error"] as const;
export type ServerHealth = (typeof SERVER_HEALTH)[number];
export type ServerHealthFilter = ServerHealth | "all";

/**
 * One state per server. "reconnect" comes first: refused credentials also fail
 * the connection, and signing in again is what fixes it.
 */
export function serverHealth(
  server: Pick<
    McpServer,
    "uuid" | "error_status" | "last_connect_failure" | "credentials_refused"
  >,
  needsReauth: ReadonlySet<string>,
): ServerHealth {
  if (server.credentials_refused || needsReauth.has(server.uuid)) {
    return "reconnect";
  }
  return server.error_status === McpServerErrorStatusEnum.enum.ERROR ||
    server.last_connect_failure
    ? "error"
    : "ok";
}

const HEALTH_RANK: Record<ServerHealth, number> = {
  reconnect: 0,
  error: 1,
  ok: 2,
};

/** Sort key of the servers page: what needs attention comes first. */
export const healthRank = (health: ServerHealth): number => HEALTH_RANK[health];
