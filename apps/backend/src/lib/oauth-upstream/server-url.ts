import { ClientSafeError } from "@/lib/client-safe-error";

import { mcpServersRepository } from "../../db/repositories";

/** The URL of a remote (SSE / Streamable HTTP) MCP server row. */
export async function upstreamServerUrl(mcpServerUuid: string): Promise<URL> {
  const server = await mcpServersRepository.findByUuid(mcpServerUuid);
  if (!server) throw new ClientSafeError("MCP server not found");
  if (
    !server.url ||
    (server.type !== "SSE" && server.type !== "STREAMABLE_HTTP")
  ) {
    throw new ClientSafeError(
      "OAuth applies only to remote (HTTP/SSE) servers.",
    );
  }
  return new URL(server.url);
}
