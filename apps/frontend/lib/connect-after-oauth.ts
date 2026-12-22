import { SESSION_KEYS } from "./constants";

/**
 * Marks that this tab sent the user to an upstream OAuth consent for one MCP
 * server. The consent comes back to /mcp-servers/<uuid>, which must connect on
 * its own, but a plain visit to that page must not: the page only reconnects
 * when this marker is present for the same server.
 */
export function markConnectAfterOAuth(mcpServerUuid: string): void {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(SESSION_KEYS.CONNECT_AFTER_OAUTH, mcpServerUuid);
}

/**
 * Reads and clears the marker. True only when it names this server, so it is
 * taken once: the page that resumes the flow is the only one that connects.
 */
export function takeConnectAfterOAuth(mcpServerUuid: string): boolean {
  if (typeof window === "undefined") return false;
  if (
    sessionStorage.getItem(SESSION_KEYS.CONNECT_AFTER_OAUTH) !== mcpServerUuid
  ) {
    return false;
  }
  sessionStorage.removeItem(SESSION_KEYS.CONNECT_AFTER_OAUTH);
  return true;
}
