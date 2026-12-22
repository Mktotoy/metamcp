/**
 * Server-side start of an upstream OAuth authorization (discovery, dynamic
 * client registration, PKCE). Runs in the backend, so upstream authorization
 * servers need no CORS for the gateway's origin. Falls back to a loopback
 * redirect URI when the upstream refuses the gateway's own callback.
 */
import { randomBytes } from "node:crypto";

import {
  discoverOAuthServerInfo,
  registerClient,
  startAuthorization,
} from "@modelcontextprotocol/sdk/client/auth.js";

import { ClientSafeError } from "@/lib/client-safe-error";
import logger from "@/utils/logger";

import { oauthSessionsRepository } from "../../db/repositories";
import {
  loopbackRedirectUri,
  primaryRedirectUri,
  type StoredClientInformation,
  type UpstreamOAuthMeta,
} from "./meta";
import {
  isRegistrationRateLimited,
  isRegistrationRefusal,
  registrationToReuse,
} from "./registration-redirect";
import { upstreamServerUrl } from "./server-url";

type ServerInfo = Awaited<ReturnType<typeof discoverOAuthServerInfo>>;

async function register(info: ServerInfo, redirectUri: string, scope?: string) {
  return registerClient(info.authorizationServerUrl, {
    metadata: info.authorizationServerMetadata,
    scope,
    clientMetadata: {
      client_name: process.env.UPSTREAM_OAUTH_CLIENT_NAME || "MetaMCP",
      redirect_uris: [redirectUri],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      ...(scope && { scope }),
    },
  });
}

/** Reuse the stored registration when it still fits, else register. */
async function ensureClient(
  info: ServerInfo,
  previous: StoredClientInformation | null | undefined,
  scope: string | undefined,
  freshRegistration: boolean,
): Promise<{
  client: StoredClientInformation;
  redirectUri: string;
  loopback: boolean;
}> {
  const loopbackUri = loopbackRedirectUri();
  const meta = registrationToReuse(
    previous,
    info.authorizationServerUrl,
    loopbackUri,
    freshRegistration,
  );
  if (previous && meta) {
    return {
      client: previous,
      redirectUri: meta.redirect_uri,
      loopback: meta.loopback === true,
    };
  }
  if (!info.authorizationServerMetadata?.registration_endpoint) {
    throw new ClientSafeError(
      "This upstream server does not support dynamic client registration.",
    );
  }
  const primary = primaryRedirectUri();
  try {
    return {
      client: await register(info, primary, scope),
      redirectUri: primary,
      loopback: false,
    };
  } catch (error) {
    if (isRegistrationRateLimited(error)) {
      throw new ClientSafeError(
        "The upstream server is limiting new client registrations. Wait a while, then try again once.",
      );
    }
    if (!isRegistrationRefusal(error)) throw error;
    logger.warn(
      `Upstream refused redirect ${primary}; retrying with a loopback redirect`,
      error instanceof Error ? error.message : error,
    );
    const loopback = loopbackRedirectUri();
    return {
      client: await register(info, loopback, scope),
      redirectUri: loopback,
      loopback: true,
    };
  }
}

export interface StartResult {
  authorizationUrl: string;
  loopback: boolean;
}

export async function startUpstreamAuthorization(
  mcpServerUuid: string,
  userId: string,
  options: { freshRegistration?: boolean } = {},
): Promise<StartResult> {
  const serverUrl = await upstreamServerUrl(mcpServerUuid);
  const info = await discoverOAuthServerInfo(serverUrl);
  const prm = info.resourceMetadata;
  const scope = prm?.scopes_supported?.join(" ") || undefined;
  const previous = (
    await oauthSessionsRepository.findByMcpServerUuid(mcpServerUuid)
  )?.client_information as StoredClientInformation | null | undefined;

  const { client, redirectUri, loopback } = await ensureClient(
    info,
    previous,
    scope,
    options.freshRegistration === true,
  );
  const state = randomBytes(32).toString("base64url");
  const resource = prm?.resource ? String(prm.resource) : undefined;
  const { authorizationUrl, codeVerifier } = await startAuthorization(
    info.authorizationServerUrl,
    {
      metadata: info.authorizationServerMetadata,
      clientInformation: client,
      redirectUrl: redirectUri,
      scope,
      state,
      resource: resource ? new URL(resource) : undefined,
    },
  );

  const meta: UpstreamOAuthMeta = {
    ...(previous?.metamcp ?? {}),
    auth_server_url: String(info.authorizationServerUrl),
    as_metadata: info.authorizationServerMetadata,
    resource,
    scope,
    redirect_uri: redirectUri,
    loopback,
    pending: { state, user_id: userId, started_at: Date.now() },
  };
  const { metamcp: _old, ...clientOnly } = client;
  await oauthSessionsRepository.upsert({
    mcp_server_uuid: mcpServerUuid,
    client_information: {
      ...clientOnly,
      issuer: info.authorizationServerMetadata?.issuer,
      metamcp: meta,
    } as never,
    code_verifier: codeVerifier,
  });
  return { authorizationUrl: authorizationUrl.toString(), loopback };
}
