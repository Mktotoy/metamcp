// OAuth-related session storage keys
export const SESSION_KEYS = {
  CODE_VERIFIER: "mcp_code_verifier",
  SERVER_URL: "mcp_server_url",
  TOKENS: "mcp_tokens",
  CLIENT_INFORMATION: "mcp_client_information",
  MCP_SERVER_UUID: "mcp_server_uuid",
  SERVER_METADATA: "mcp_server_metadata",
  CONNECT_AFTER_OAUTH: "mcp_connect_after_oauth",
  /** The server whose /reconnect page this tab left to sign in upstream. */
  RECONNECT_PAGE: "mcp_reconnect_page",
} as const;

// Helper function to create server-specific session storage keys
export function getServerSpecificKey(
  baseKey: string,
  serverUrl: string,
): string {
  return `${baseKey}_${btoa(serverUrl).replace(/[^a-zA-Z0-9]/g, "")}`;
}

export type ConnectionStatus =
  | "connecting"
  | "disconnected"
  | "connected"
  | "error"
  | "error-connecting-to-proxy";
