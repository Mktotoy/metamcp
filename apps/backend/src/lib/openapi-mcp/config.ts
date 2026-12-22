/**
 * How an OpenAPI server's configuration is kept in its `mcp_servers.env`.
 *
 * Keys (all strings, so the row round-trips through the edit dialog):
 *  - OPENAPI_ID: random id, the route segment `/openapi-mcp/<id>/mcp`;
 *  - OPENAPI_BASE_URL: upstream base URL;
 *  - OPENAPI_SPEC_URL: where the document was read from, when it was a URL;
 *  - OPENAPI_TOOLS: base64url JSON of the compiled tools;
 *  - OPENAPI_AUTH: base64url JSON `{kind, in, name, value}`, `value` sealed
 *    with the token KEK (never readable from the row in clear).
 */
import { ClientSafeError } from "@/lib/client-safe-error";

import type { CompiledTool, OpenApiServerConfig, UpstreamAuth } from "./types";

export const ENV_ID = "OPENAPI_ID";
const ENV_BASE = "OPENAPI_BASE_URL";
const ENV_SPEC = "OPENAPI_SPEC_URL";
const ENV_TOOLS = "OPENAPI_TOOLS";
const ENV_AUTH = "OPENAPI_AUTH";

/** The row is read on every call, so its tools stay a reasonable size. */
const MAX_TOOLS_BYTES = 2 * 1024 * 1024;

const enc = (v: unknown) =>
  Buffer.from(JSON.stringify(v)).toString("base64url");
const dec = <T>(v: string): T =>
  JSON.parse(Buffer.from(v, "base64url").toString("utf8")) as T;

export function configToEnv(cfg: OpenApiServerConfig): Record<string, string> {
  const tools = enc(cfg.tools);
  if (tools.length > MAX_TOOLS_BYTES) {
    throw new ClientSafeError(
      "The chosen operations are too large together: choose fewer",
    );
  }
  const env: Record<string, string> = {
    [ENV_ID]: cfg.id,
    [ENV_BASE]: cfg.baseUrl,
    [ENV_TOOLS]: tools,
  };
  if (cfg.specUrl) env[ENV_SPEC] = cfg.specUrl;
  if (cfg.auth) env[ENV_AUTH] = enc(cfg.auth);
  return env;
}

export function configFromEnv(
  env: Record<string, string> | null | undefined,
): OpenApiServerConfig | null {
  if (!env?.[ENV_ID] || !env[ENV_BASE] || !env[ENV_TOOLS]) return null;
  try {
    return {
      id: env[ENV_ID],
      baseUrl: env[ENV_BASE],
      specUrl: env[ENV_SPEC] || undefined,
      tools: dec<CompiledTool[]>(env[ENV_TOOLS]),
      auth: env[ENV_AUTH] ? dec<UpstreamAuth>(env[ENV_AUTH]) : undefined,
    };
  } catch {
    return null;
  }
}
