import { ClientSafeError } from "@/lib/client-safe-error";

/**
 * The procedures that use this are admin-only, and an admin needs the
 * upstream's own OAuth error (refused redirect_uri, invalid_grant...) to act
 * on it: keep it, truncated, as a client-safe message.
 */
export function asUpstreamOAuthError(error: unknown): unknown {
  if (error instanceof ClientSafeError) return error;
  const detail =
    error instanceof Error ? error.message.slice(0, 300) : "unknown error";
  return new ClientSafeError(`Upstream OAuth failed: ${detail}`);
}
