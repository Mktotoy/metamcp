/**
 * `/admin-mcp`: the administration MCP server (lib/admin-mcp/server).
 *
 * Answers only on the hosts `ADMIN_MCP_HOSTS` names, and only to an
 * operator-scope admin-plane key whose owner is an enabled administrator, all
 * re-read on every request. A browser session is refused: this surface never
 * acts on a cookie. Stateless Streamable HTTP, one MCP server per request.
 */
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { TRPCError } from "@trpc/server";
import { getHTTPStatusCodeFromError } from "@trpc/server/http";
import express from "express";

import { adminMcpServedOn } from "@/lib/admin-mcp/hosts";
import { buildAdminMcpServer } from "@/lib/admin-mcp/server";
import { describeDbError } from "@/lib/db-error-summary";
import { trpcAdminKeyRateLimitMiddleware } from "@/middleware/trpc-admin-key-rate-limit.middleware";
import { trpcRateLimitMiddleware } from "@/middleware/trpc-rate-limit.middleware";
import { createContext } from "@/trpc";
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

router.post("/", async (req, res) => {
  try {
    const ctx = await createContext({ req, res });
    if (!ctx.authOrigin) return rpcError(res, 401, "Unauthorized");
    if (ctx.authOrigin.scope !== "operator" || ctx.user?.role !== "admin") {
      return rpcError(res, 403, "Forbidden");
    }
    const server = buildAdminMcpServer(appRouter.createCaller(ctx).frontend);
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
