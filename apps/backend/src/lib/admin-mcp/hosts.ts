import type { IncomingHttpHeaders } from "node:http";

/**
 * Whether `/admin-mcp` answers on the host this request was sent to.
 *
 * `ADMIN_MCP_HOSTS` lists the host names it is served on (comma-separated,
 * without port). Unset or empty, the surface does not exist. Naming hosts
 * rather than switching it on keeps it off a public domain that reaches the
 * same process, and refuses a DNS-rebound browser.
 *
 * The frontend's rewrite replaces `X-Forwarded-Host` with the Host it was
 * asked for, so the value is the one the reverse proxy routed on.
 */
export function adminMcpServedOn(
  headers: IncomingHttpHeaders,
  configured: string | undefined = process.env.ADMIN_MCP_HOSTS,
): boolean {
  const allowed = (configured ?? "")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
  const forwarded = headers["x-forwarded-host"];
  const asked =
    (Array.isArray(forwarded) ? forwarded[0] : forwarded) || headers.host;
  const name = asked?.trim().toLowerCase().replace(/:\d+$/, "");
  return name !== undefined && allowed.includes(name);
}
