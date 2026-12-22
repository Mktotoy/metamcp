/**
 * Tells a refused grant (only a new consent fixes it: invalid_grant, revoked
 * access...) from a transient failure (network, 5xx, rate limit). Only the
 * first flags the server as needing reauthorization.
 */
import { OAuthError } from "@modelcontextprotocol/sdk/server/auth/errors.js";

const TRANSIENT_CODES = new Set([
  "server_error",
  "temporarily_unavailable",
  "too_many_requests",
]);

export function refusalNeedsReauth(error: unknown): boolean {
  // Anything that is not an OAuth error response (fetch failure, timeout,
  // unparseable body) is transient: the grant may still be valid.
  if (!(error instanceof OAuthError)) return false;
  return !TRANSIENT_CODES.has(error.errorCode ?? "");
}
