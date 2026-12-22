/**
 * Fresh upstream access tokens for the gateway's own connections: refreshed
 * server-side shortly before expiry, or on demand after an upstream 401.
 * One refresh at a time per server (refresh tokens may rotate).
 */
import {
  discoverOAuthServerInfo,
  refreshAuthorization,
} from "@modelcontextprotocol/sdk/client/auth.js";

import logger from "@/utils/logger";

import { oauthSessionsRepository } from "../../db/repositories";
import {
  REFRESH_SKEW_MS,
  type StoredClientInformation,
  type StoredTokens,
  type UpstreamOAuthMeta,
} from "./meta";
import { refusalNeedsReauth } from "./refresh-failure";
import { upstreamServerUrl } from "./server-url";

const inFlight = new Map<string, Promise<string | null>>();

/** No-op kept for callers that reset state after a new grant. */
export function forgetCachedToken(mcpServerUuid: string): void {
  inFlight.delete(mcpServerUuid);
}

/** Legacy rows (browser flow) carry no metadata: rediscover it once. */
async function metaFor(
  uuid: string,
  client: StoredClientInformation,
): Promise<UpstreamOAuthMeta> {
  if (client.metamcp?.auth_server_url) return client.metamcp;
  const info = await discoverOAuthServerInfo(await upstreamServerUrl(uuid));
  return {
    auth_server_url: String(info.authorizationServerUrl),
    as_metadata: info.authorizationServerMetadata,
    resource: info.resourceMetadata?.resource
      ? String(info.resourceMetadata.resource)
      : undefined,
    redirect_uri: "",
    loopback: false,
  };
}

async function refresh(uuid: string): Promise<string | null> {
  const session = await oauthSessionsRepository.findByMcpServerUuid(uuid);
  const tokens = session?.tokens as StoredTokens | null | undefined;
  const client = session?.client_information as StoredClientInformation | null;
  if (!session || !tokens?.refresh_token || !client?.client_id) {
    return tokens?.access_token ?? null;
  }
  const meta = await metaFor(uuid, client);
  const { metamcp: _m, ...clientOnly } = client;
  try {
    const fresh = await refreshAuthorization(meta.auth_server_url, {
      metadata: meta.as_metadata,
      clientInformation: clientOnly,
      refreshToken: tokens.refresh_token,
      resource: meta.resource ? new URL(meta.resource) : undefined,
    });
    const stored: StoredTokens = {
      ...fresh,
      refresh_token: fresh.refresh_token ?? tokens.refresh_token,
      issuer: client.issuer,
    };
    await oauthSessionsRepository.update({
      mcp_server_uuid: uuid,
      tokens: stored as never,
      client_information: {
        ...clientOnly,
        metamcp: { ...meta, obtained_at: Date.now(), needs_reauth: false },
      } as never,
    });
    logger.info(`Upstream OAuth token refreshed for server ${uuid}`);
    return stored.access_token;
  } catch (error) {
    const detail = error instanceof Error ? error.message : error;
    if (!refusalNeedsReauth(error)) {
      // Transient (network, 5xx, rate limit): keep the grant, retry later.
      logger.warn(
        `Upstream OAuth refresh failed for server ${uuid} (transient, grant kept)`,
        detail,
      );
      return null;
    }
    logger.error(
      `Upstream OAuth refresh refused for server ${uuid}; reauthorization needed`,
      detail,
    );
    await oauthSessionsRepository.update({
      mcp_server_uuid: uuid,
      client_information: {
        ...clientOnly,
        metamcp: { ...meta, needs_reauth: true },
      } as never,
    });
    return null;
  }
}

function isExpiring(tokens: StoredTokens, obtainedAt: number): boolean {
  if (!tokens.expires_in) return false;
  return Date.now() >= obtainedAt + tokens.expires_in * 1000 - REFRESH_SKEW_MS;
}

/**
 * The access token to present upstream, refreshed when about to expire, or
 * when `force` is set (after a 401). Null when the server has no OAuth grant.
 */
export async function getUpstreamAccessToken(
  uuid: string,
  opts: { force?: boolean } = {},
): Promise<string | null> {
  const running = inFlight.get(uuid);
  if (running) return running;
  const session = await oauthSessionsRepository.findByMcpServerUuid(uuid);
  const tokens = session?.tokens as StoredTokens | null | undefined;
  if (!session || !tokens?.access_token) return null;
  const client = session.client_information as StoredClientInformation | null;
  // Rows from the browser flow have no obtained_at: their last write is the
  // best estimate; with no date at all, wait for a 401 instead.
  const obtainedAt =
    client?.metamcp?.obtained_at ??
    (session.updated_at instanceof Date
      ? session.updated_at.getTime()
      : Date.now());
  if (!opts.force && !isExpiring(tokens, obtainedAt))
    return tokens.access_token;

  const job = refresh(uuid).finally(() => inFlight.delete(uuid));
  inFlight.set(uuid, job);
  return job;
}
