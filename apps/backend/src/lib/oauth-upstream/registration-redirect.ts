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
  loopbackUri: string,
): UpstreamOAuthMeta | undefined {
  const meta = previous?.client_id ? previous.metamcp : undefined;
  if (!meta || meta.auth_server_url !== String(authServerUrl)) return undefined;
  // A loopback registration is reused only while the loopback redirect is the
  // same one it was made with. Each new registration hits the upstream's
  // registration rate limit, so every click used to spend one.
  if (meta.loopback) {
    return meta.redirect_uri === loopbackUri ? meta : undefined;
  }
  return meta;
}

/**
 * The stored registration to reuse for this attempt, or nothing. A fresh
 * registration (the person asked for one, because the upstream no longer
 * recognises the stored client) never reuses.
 */
export function registrationToReuse(
  previous: StoredClientInformation | null | undefined,
  authServerUrl: URL | string,
  loopbackUri: string,
  freshRegistration: boolean,
): UpstreamOAuthMeta | undefined {
  if (freshRegistration) return undefined;
  return reusableMeta(previous, authServerUrl, loopbackUri);
}

/**
 * True when the upstream refused a registration because too many were made in
 * a row. Quoted to the person so they know to wait instead of clicking again.
 */
export function isRegistrationRateLimited(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error);
  return /rate limit|too many requests|429/i.test(text);
}
