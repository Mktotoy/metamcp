/**
 * Run one compiled tool against the upstream API and turn the HTTP response
 * into an MCP tool result. The response text is capped so a large payload
 * cannot flood the model's context.
 */
import type { FetchLike } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

import { openSecret } from "./config";
import type { CompiledTool, OpenApiServerConfig } from "./types";

const MAX_TEXT = 50_000;

const fail = (text: string): CallToolResult => ({
  content: [{ type: "text", text }],
  isError: true,
});

export async function executeTool(
  cfg: OpenApiServerConfig,
  tool: CompiledTool,
  args: Record<string, unknown>,
  fetchImpl: FetchLike,
): Promise<CallToolResult> {
  let path = tool.path;
  const query = new URLSearchParams();
  const headers: Record<string, string> = { accept: "application/json" };
  for (const p of tool.params) {
    const value = args[p.key];
    if (value === undefined || value === null || value === "") {
      if (p.required) return fail(`Missing required parameter: ${p.key}`);
      continue;
    }
    const text =
      typeof value === "object" ? JSON.stringify(value) : String(value);
    if (p.in === "path")
      path = path.replaceAll(`{${p.name}}`, encodeURIComponent(text));
    else if (p.in === "header") headers[p.name] = text;
    else if (Array.isArray(value))
      for (const v of value) query.append(p.name, String(v));
    else query.append(p.name, text);
  }
  if (cfg.auth) {
    const secret = openSecret(cfg.auth.value);
    if (cfg.auth.in === "header") headers[cfg.auth.name] = secret;
    else query.set(cfg.auth.name, secret);
  }
  let body: string | undefined;
  if (tool.hasBody && args.body !== undefined) {
    body =
      typeof args.body === "string" ? args.body : JSON.stringify(args.body);
    headers["content-type"] = "application/json";
  } else if (tool.bodyRequired) {
    return fail("Missing required parameter: body");
  }
  const qs = query.toString();
  const url = `${cfg.baseUrl.replace(/\/$/, "")}${path}${qs ? `?${qs}` : ""}`;
  let response: Response;
  try {
    response = await fetchImpl(url, { method: tool.method, headers, body });
  } catch (error) {
    return fail(
      `Request failed: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  let text = await response.text();
  if (text.length > MAX_TEXT) text = `${text.slice(0, MAX_TEXT)}\n…(truncated)`;
  return {
    content: [{ type: "text", text: `HTTP ${response.status}\n${text}` }],
    isError: !response.ok,
  };
}
