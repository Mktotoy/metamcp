/**
 * `/openapi-mcp/<id>/mcp`: the MCP endpoint of a server built from an OpenAPI
 * document. Only the gateway's own pool calls it (the row's URL points here),
 * with the row's bearer token, which is checked in constant time. Stateless
 * Streamable HTTP: one short-lived MCP server per request.
 */
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express from "express";

import { describeDbError } from "@/lib/db-error-summary";
import { constantTimeEquals } from "@/lib/m365/crypto";
import { resolveServerBearerToken } from "@/lib/metamcp/server-bearer-crypto";
import { configFromEnv } from "@/lib/openapi-mcp/config";
import { findOpenApiServerRow } from "@/lib/openapi-mcp/lookup";
import { buildOpenApiMcpServer } from "@/lib/openapi-mcp/mcp-server";
import { upstreamApiFetch } from "@/lib/openapi-mcp/spec-fetch";
import logger from "@/utils/logger";

const router = express.Router();

const ID_PATTERN = /^[a-zA-Z0-9-]{8,64}$/;

const rpcError = (res: express.Response, status: number, message: string) =>
  res
    .status(status)
    .json({ jsonrpc: "2.0", error: { code: -32000, message }, id: null });

router.post("/:id/mcp", async (req, res) => {
  const id = req.params.id;
  if (!ID_PATTERN.test(id)) return rpcError(res, 404, "Not found");
  try {
    const row = await findOpenApiServerRow(id);
    const cfg = row ? configFromEnv(row.env) : null;
    const expected = row ? resolveServerBearerToken(row.bearerToken) : null;
    const auth = req.headers.authorization ?? "";
    const presented = auth.startsWith("Bearer ") ? auth.slice(7) : "";
    if (
      !row ||
      !cfg ||
      !expected ||
      !presented ||
      !constantTimeEquals(presented, expected)
    ) {
      return rpcError(res, 401, "Unauthorized");
    }
    const server = buildOpenApiMcpServer(cfg, upstreamApiFetch(), row.name);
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
    logger.error("OpenAPI MCP request failed:", describeDbError(error));
    if (!res.headersSent) rpcError(res, 500, "Internal error");
  }
});

router.all("/:id/mcp", (_req, res) => rpcError(res, 405, "Method not allowed"));

export default router;
