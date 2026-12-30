/**
 * Server-side end of an upstream OAuth authorization: the browser (or the
 * person, for a loopback redirect) hands back `code` and `state`; the backend
 * checks the single-use state against the pending attempt, exchanges the code
 * with the PKCE verifier it kept, and stores the tokens (encrypted at rest).
 */
import { exchangeAuthorization } from "@modelcontextprotocol/sdk/client/auth.js";

import { ClientSafeError } from "@/lib/client-safe-error";

import { oauthSessionsRepository } from "../../db/repositories";
import { refusedCredentials } from "../metamcp/refused-credentials";
import {
  PENDING_TTL_MS,
  type StoredClientInformation,
  type StoredTokens,
} from "./meta";
import { forgetCachedToken } from "./token-refresh";

/** Extract code/state from a pasted callback URL or a raw query string. */
export function parseCallback(input: string): { code: string; state: string } {
  const query = input.includes("?")
    ? input.slice(input.indexOf("?") + 1)
    : input;
  const params = new URLSearchParams(query.split("#")[0]);
  const error = params.get("error");
  if (error) {
    throw new ClientSafeError(
      `The upstream server refused the authorization (${error}).`,
    );
  }
  const code = params.get("code");
  const state = params.get("state");
  if (!code || !state) {
    throw new ClientSafeError("The callback URL has no code or state.");
  }
  return { code, state };
}

export async function completeUpstreamAuthorization(
  code: string,
  state: string,
  userId: string,
): Promise<{ mcpServerUuid: string }> {
  const session = await oauthSessionsRepository.findByPendingState(state);
  const client = session?.client_information as StoredClientInformation | null;
  const meta = client?.metamcp;
  const pending = meta?.pending;
  if (!session || !client || !meta || !pending || pending.state !== state) {
    throw new ClientSafeError("Unknown or already used authorization state.");
  }
  if (pending.user_id !== userId) {
    throw new ClientSafeError(
      "This authorization was started by another user.",
    );
  }
  if (Date.now() - pending.started_at > PENDING_TTL_MS) {
    throw new ClientSafeError(
      "This authorization has expired, start it again.",
    );
  }
  if (!session.code_verifier) {
    throw new ClientSafeError(
      "The authorization attempt has no PKCE verifier.",
    );
  }

  // Consume the state before the exchange: a code is single-use either way.
  const { pending: _spent, ...metaWithoutPending } = meta;
  const { metamcp: _m, ...clientOnly } = client;
  await oauthSessionsRepository.update({
    mcp_server_uuid: session.mcp_server_uuid,
    client_information: { ...clientOnly, metamcp: metaWithoutPending } as never,
  });

  const tokens = await exchangeAuthorization(meta.auth_server_url, {
    metadata: meta.as_metadata,
    clientInformation: clientOnly,
    authorizationCode: code,
    codeVerifier: session.code_verifier,
    redirectUri: meta.redirect_uri,
    resource: meta.resource ? new URL(meta.resource) : undefined,
  });

  const stored: StoredTokens = { ...tokens, issuer: client.issuer };
  await oauthSessionsRepository.update({
    mcp_server_uuid: session.mcp_server_uuid,
    tokens: stored as never,
    client_information: {
      ...clientOnly,
      metamcp: {
        ...metaWithoutPending,
        obtained_at: Date.now(),
        needs_reauth: false,
      },
    } as never,
  });
  forgetCachedToken(session.mcp_server_uuid);
  refusedCredentials.clear(session.mcp_server_uuid);
  return { mcpServerUuid: session.mcp_server_uuid };
}
