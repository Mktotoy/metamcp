/**
 * `/admin-mcp`: the administration MCP server (lib/admin-mcp/server).
 *
 * Answers only on the hosts `ADMIN_MCP_HOSTS` names, and only to an enabled
 * administrator, re-read on every request, who signed in with OAuth for this
 * surface (lib/admin-mcp/oauth) or owns the operator-scope admin-plane key
 * presented. A browser session is refused: this surface never acts on a
 * cookie. Stateless Streamable HTTP, one MCP server per request.
 */
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";
import express from "express";

import { adminMcpServedOn } from "@/lib/admin-mcp/hosts";
import {
  adminMcpChallenge,
  adminMcpOAuthToken,
  resolveAdminMcpOAuth,
} from "@/lib/admin-mcp/oauth";
import { buildAdminMcpServer } from "@/lib/admin-mcp/server";
import { describeDbError } from "@/lib/db-error-summary";
import {
  ADMIN_KEY_RATE_LIMIT_MESSAGE,
  ADMIN_KEY_RATE_LIMIT_WINDOW_MS,
  trpcAdminKeyRateLimitMiddleware,
} from "@/middleware/trpc-admin-key-rate-limit.middleware";
import { trpcRateLimitMiddleware } from "@/middleware/trpc-rate-limit.middleware";
import { type Context, createContext } from "@/trpc";
import logger from "@/utils/logger";

import { appRouter } from "./trpc";

const router = express.Router();

const rpcError = (res: express.Response, status: number, message: string) =>
  res
    .status(status)
    .json({ jsonrpc: "2.0", error: { code: -32000, message }, id: null });

router.use((req, res, next) => {
  if (!adminMcpServedOn(req.headers)) return rpcError(res, 404, "Not found");
  next();
});
router.use(trpcRateLimitMiddleware);
router.use(trpcAdminKeyRateLimitMiddleware);

function unauthorized(req: express.Request, res: express.Response) {
  res.set("WWW-Authenticate", adminMcpChallenge(req));
  return rpcError(res, 401, "Unauthorized");
}

/** The request's context, or null once an OAuth token was refused. */
async function authenticate(
  req: express.Request,
  res: express.Response,
): Promise<Context | null> {
  const token = adminMcpOAuthToken(req);
  if (!token) return createContext({ req, res });
  const result = await resolveAdminMcpOAuth(token, req, res);
  if (result.ok) return result.ctx;
  if (result.status === 401) {
    unauthorized(req, res);
  } else if (result.status === 429) {
    res.set("Retry-After", String(ADMIN_KEY_RATE_LIMIT_WINDOW_MS / 1000));
    rpcError(res, 429, ADMIN_KEY_RATE_LIMIT_MESSAGE);
  } else {
    if (result.insufficientScope) {
      res.set("WWW-Authenticate", adminMcpChallenge(req, "insufficient_scope"));
    }
    rpcError(res, 403, "Forbidden");
  }
  return null;
}

router.post("/", async (req, res) => {
  try {
    const ctx = await authenticate(req, res);
    if (!ctx) return;
    if (!ctx.authOrigin) return unauthorized(req, res);
    if (ctx.authOrigin.scope !== "operator" || ctx.user?.role !== "admin") {
      return rpcError(res, 403, "Forbidden");
    }
    const server = buildAdminMcpServer(
      appRouter.createCaller(ctx).frontend,
      ctx.user.id,
    );
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (error) {
    // createContext refuses an address outside the key's IP policy (403) and
    // a spent failure budget (429) by throwing.
    if (error instanceof TRPCError && error.code !== "INTERNAL_SERVER_ERROR") {
      return rpcError(res, getHTTPStatusCodeFromError(error), error.message);
    }
    logger.error("Admin MCP request failed:", describeDbError(error));
    if (!res.headersSent) rpcError(res, 500, "Internal error");
  }
});

router.all("/", (_req, res) => rpcError(res, 405, "Method not allowed"));

export default router;
