/**
 * Decides when an upstream registration can be reused and when the loopback
 * redirect (RFC 8252) is the right fallback. Kept apart from flow-start so the
 * rule can be tested without the discovery and database code.
 */
import { OAuthError } from "@modelcontextprotocol/sdk/server/auth/errors.js";

import type { StoredClientInformation, UpstreamOAuthMeta } from "./meta";

/**
 * True when the upstream answered its registration endpoint with an OAuth
 * error (RFC 7591 §3.2.2: invalid_redirect_uri, invalid_client_metadata...).
 * Only that justifies retrying with the loopback redirect. A network failure
 * is not a refusal of the redirect, so it must surface as itself.
 */
export function isRegistrationRefusal(error: unknown): boolean {
  return error instanceof OAuthError;
}

/**
 * The stored registration's metadata when it can be reused: same authorization
 * server, and registered with the gateway's own callback. A loopback
 * registration is never reused: it was made when the gateway's own callback
 * was refused, and that may no longer be true (env fixed, upstream changed).
 */
export function reusableMeta(
  previous: StoredClientInformation | null | undefined,
  authServerUrl: URL | string,
): UpstreamOAuthMeta | undefined {
  const meta = previous?.client_id ? previous.metamcp : undefined;
  if (!meta || meta.auth_server_url !== String(authServerUrl)) return undefined;
  return meta.loopback ? undefined : meta;
}
