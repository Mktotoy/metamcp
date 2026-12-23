import type { IncomingHttpHeaders } from "node:http";

/** Where the administration MCP server is mounted. */
export const ADMIN_MCP_PATH = "/admin-mcp";

function namedHosts(configured: string | undefined): string[] {
  return (configured ?? "")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
}

/** The host this request was sent to, lower case, with its port if it has one. */
function askedHost(headers: IncomingHttpHeaders): string | undefined {
  const forwarded = headers["x-forwarded-host"];
  const asked =
    (Array.isArray(forwarded) ? forwarded[0] : forwarded) || headers.host;
  return asked?.trim().toLowerCase();
}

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
  const name = askedHost(headers)?.replace(/:\d+$/, "");
  return name !== undefined && namedHosts(configured).includes(name);
}

/**
 * The origin the client used to reach `/admin-mcp`. Call it only once
 * `adminMcpServedOn` accepted the request: that check is what makes the host
 * safe to write into a header or a document. Without a proxy to say which
 * scheme the client used, it is taken to be the one of `APP_URL`.
 */
export function adminMcpOrigin(
  headers: IncomingHttpHeaders,
  appUrl: string | undefined = process.env.APP_URL,
): string {
  const proto = headers["x-forwarded-proto"];
  const scheme =
    (Array.isArray(proto) ? proto[0] : proto)?.split(",")[0].trim() ||
    appUrl?.split(":")[0];
  return `${scheme === "http" ? "http" : "https"}://${askedHost(headers)}`;
}

/**
 * Whether an OAuth `resource` parameter (RFC 8707) names the administration
 * MCP server: its exact path on one of the named hosts, and nothing else.
 */
export function isAdminMcpResource(
  resource: unknown,
  configured: string | undefined = process.env.ADMIN_MCP_HOSTS,
): boolean {
  if (typeof resource !== "string" || !URL.canParse(resource)) return false;
  const url = new URL(resource);
  return (
    (url.protocol === "https:" || url.protocol === "http:") &&
    url.pathname === ADMIN_MCP_PATH &&
    !url.search &&
    !url.hash &&
    !url.username &&
    !url.password &&
    namedHosts(configured).includes(url.hostname)
  );
}

/** Whether the surface exists at all. */
export function adminMcpConfigured(
  configured: string | undefined = process.env.ADMIN_MCP_HOSTS,
): boolean {
  return namedHosts(configured).length > 0;
}
