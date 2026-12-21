/**
 * How an OpenAPI server's configuration is kept in its `mcp_servers.env`.
 *
 * Keys (all strings, so the row round-trips through the edit dialog):
 *  - OPENAPI_ID: random id, the route segment `/openapi-mcp/<id>/mcp`;
 *  - OPENAPI_BASE_URL: upstream base URL;
 *  - OPENAPI_TOOLS: base64url JSON of the compiled tools;
 *  - OPENAPI_AUTH: base64url JSON `{in, name, value}`, `value` sealed with the
 *    token KEK under its own context (never readable from the row in clear).
 */
import { getTokenKek } from "@/lib/m365/config";
import { decryptRefreshToken, encryptRefreshToken } from "@/lib/m365/crypto";

import type { CompiledTool, OpenApiServerConfig, UpstreamAuth } from "./types";

const PREFIX = "enc:v1:";
const CONTEXT = "metamcp.openapi_upstream_auth";

export const ENV_ID = "OPENAPI_ID";
const ENV_BASE = "OPENAPI_BASE_URL";
const ENV_TOOLS = "OPENAPI_TOOLS";
const ENV_AUTH = "OPENAPI_AUTH";

const enc = (v: unknown) =>
  Buffer.from(JSON.stringify(v)).toString("base64url");
const dec = <T>(v: string): T =>
  JSON.parse(Buffer.from(v, "base64url").toString("utf8")) as T;

export function sealSecret(plaintext: string): string {
  const kek = getTokenKek();
  if (!kek) {
    throw new Error("M365_TOKEN_KEK must be set to store an API credential");
  }
  return PREFIX + encryptRefreshToken(plaintext, kek.kek, kek.kekId, CONTEXT);
}

export function openSecret(stored: string): string {
  if (!stored.startsWith(PREFIX)) return stored;
  const kek = getTokenKek();
  if (!kek)
    throw new Error(
      "API credential is encrypted but M365_TOKEN_KEK is not set",
    );
  return decryptRefreshToken(stored.slice(PREFIX.length), kek.kek, CONTEXT);
}

export function configToEnv(cfg: OpenApiServerConfig): Record<string, string> {
  const env: Record<string, string> = {
    [ENV_ID]: cfg.id,
    [ENV_BASE]: cfg.baseUrl,
    [ENV_TOOLS]: enc(cfg.tools),
  };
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
      tools: dec<CompiledTool[]>(env[ENV_TOOLS]),
      auth: env[ENV_AUTH] ? dec<UpstreamAuth>(env[ENV_AUTH]) : undefined,
    };
  } catch {
    return null;
  }
}
