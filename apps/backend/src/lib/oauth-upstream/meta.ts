/**
 * What the gateway remembers about a server-side upstream OAuth grant. Stored
 * under `client_information.metamcp` (jsonb) so no schema change is needed;
 * the zod response schemas strip it, so it never reaches the browser.
 */
import type {
  AuthorizationServerMetadata,
  OAuthClientInformationMixed,
  OAuthTokens,
} from "@modelcontextprotocol/sdk/shared/auth.js";

export interface PendingAuthorization {
  state: string;
  user_id: string;
  started_at: number;
}

export interface UpstreamOAuthMeta {
  auth_server_url: string;
  as_metadata?: AuthorizationServerMetadata;
  resource?: string;
  scope?: string;
  redirect_uri: string;
  loopback: boolean;
  obtained_at?: number;
  needs_reauth?: boolean;
  pending?: PendingAuthorization;
}

export type StoredClientInformation = OAuthClientInformationMixed & {
  issuer?: string;
  metamcp?: UpstreamOAuthMeta;
};

export type StoredTokens = OAuthTokens & { issuer?: string };

/** Pending authorizations older than this are refused at completion. */
export const PENDING_TTL_MS = 15 * 60 * 1000;

/** Refresh this long before the access token expires. */
export const REFRESH_SKEW_MS = 60 * 1000;

/** The origin whose pages start and finish a sign-in, without a final slash. */
export function gatewayPageBase(): string {
  const base =
    process.env.UPSTREAM_OAUTH_REDIRECT_BASE ||
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    "http://localhost:12008";
  return base.replace(/\/+$/, "");
}

/** Redirect URI used when the upstream accepts the gateway's own origin. */
export function primaryRedirectUri(): string {
  return `${gatewayPageBase()}/fe-oauth/callback`;
}

/**
 * Loopback redirect URI (RFC 8252) for upstreams that only accept
 * localhost/127.0.0.1 at registration. Nothing listens there: the person
 * copies the URL the browser lands on back into MetaMCP, which then finishes
 * the exchange server-side.
 */
export function loopbackRedirectUri(): string {
  return (
    process.env.UPSTREAM_OAUTH_LOOPBACK_REDIRECT ||
    "http://127.0.0.1:33418/fe-oauth/callback"
  );
}
