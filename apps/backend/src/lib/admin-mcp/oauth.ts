/**
 * OAuth sign-in on `/admin-mcp`.
 *
 * A grant made for this surface carries the scope `ADMIN_MCP_OAUTH_SCOPE`,
 * which only an administrator can be granted (routers/oauth/authorization).
 * It is accepted here and refused on `/metamcp/*`; a connector's `mcp` token
 * is accepted there and refused here. `/trpc` accepts neither.
 *
 * An accepted request runs as an operator-scope admin-plane request, so what
 * it may call, the reason, the audit row and the change budget are those of an
 * operator key. The account and its role are re-read on every request.
 */
import { ADMIN_MCP_OAUTH_SCOPE, isOAuthClientApproved } from "@repo/zod-types";
import type express from "express";

import type { Session, User } from "@/auth";
import { oauthRepository, usersRepository } from "@/db/repositories";
import {
  adminPlaneTokenAuthDisabled,
  emitAccepted,
  emitDenied,
} from "@/lib/admin-plane-auth";
import { auditRequestContext } from "@/lib/audit/audit-emitter";
import {
  getAdminKeyRateLimitIdentifier,
  trpcAdminKeyRateLimiter,
} from "@/lib/auth-rate-limiter";
import { isCimdRowBlocked } from "@/routers/oauth/cimd-config";
import type { Context } from "@/trpc";

import { ADMIN_MCP_PATH, adminMcpOrigin } from "./hosts";

export type AdminMcpOAuthResult =
  | { ok: true; ctx: Context }
  | { ok: false; status: 401 | 403 | 429; insufficientScope?: true };

/** The OAuth access token a request carries, if that is what its bearer is. */
export function adminMcpOAuthToken(req: express.Request): string | null {
  const token = req.headers.authorization?.match(
    /^Bearer (mcp_token_.+)$/,
  )?.[1];
  return token ?? null;
}

export async function resolveAdminMcpOAuth(
  token: string,
  req: express.Request,
  res: express.Response,
): Promise<AdminMcpOAuthResult> {
  if (adminPlaneTokenAuthDisabled()) return { ok: false, status: 401 };

  // Checked here as well as in the middleware, which defers a request that
  // carries a cookie. This path never reads one.
  const caller = getAdminKeyRateLimitIdentifier(req);
  if (trpcAdminKeyRateLimiter.isCurrentlyLimited(caller)) {
    return { ok: false, status: 429 };
  }
  const refuse = (
    status: 401 | 403,
    reason: Parameters<typeof emitDenied>[2],
  ): AdminMcpOAuthResult => {
    trpcAdminKeyRateLimiter.recordFailedAttempt(caller);
    emitDenied(req, token, reason, status);
    return {
      ok: false,
      status,
      ...(reason === "wrong_scope" ? { insufficientScope: true } : {}),
    };
  };

  const grant = await oauthRepository.getAccessToken(token);
  if (!grant) return refuse(401, "unknown_key");
  // Every client meets this once per token lifetime, then refreshes: neither
  // a failed attempt nor worth an audit row.
  if (Date.now() >= grant.expires_at.getTime()) {
    return { ok: false, status: 401 };
  }
  if (grant.scope !== ADMIN_MCP_OAUTH_SCOPE) return refuse(403, "wrong_scope");

  const client = await oauthRepository.getClient(grant.client_id);
  if (!isOAuthClientApproved(client) || isCimdRowBlocked(client)) {
    return refuse(401, "client_not_approved");
  }
  const [account, role, disabled] = await Promise.all([
    usersRepository.findById(grant.user_id),
    usersRepository.findRoleById(grant.user_id),
    usersRepository.isDisabled(grant.user_id),
  ]);
  if (!account || disabled) return refuse(401, "owner_disabled");
  if (role !== "admin") return refuse(403, "owner_not_admin");

  emitAccepted(
    req,
    token,
    account.id,
    grant.family_id,
    "operator",
    grant.client_id,
  );
  return {
    ok: true,
    ctx: {
      req,
      res,
      user: { ...account, role } as unknown as User,
      // Synthetic and never stored, like an admin-plane key's
      // (lib/admin-plane-auth): only its presence is read.
      session: {
        id: `admin-mcp-oauth-${grant.family_id}`,
        token: "admin-mcp-oauth",
        userId: account.id,
      } as unknown as Session,
      authOrigin: {
        kind: "admin_plane",
        key_uuid: grant.family_id,
        owner_user_id: account.id,
        scope: "operator",
        oauth_client_id: grant.client_id,
      },
      audit: auditRequestContext(req),
    },
  };
}

/**
 * The `WWW-Authenticate` value that sends an MCP client to the sign-in. Only
 * for a request `adminMcpServedOn` accepted (see `adminMcpOrigin`).
 */
export function adminMcpChallenge(
  req: express.Request,
  error?: "insufficient_scope",
): string {
  const metadata = `${adminMcpOrigin(req.headers)}/.well-known/oauth-protected-resource${ADMIN_MCP_PATH}`;
  return [
    `Bearer realm="MetaMCP"`,
    ...(error ? [`error="${error}"`] : []),
    `scope="${ADMIN_MCP_OAUTH_SCOPE}"`,
    `resource_metadata="${metadata}"`,
  ].join(", ");
}
