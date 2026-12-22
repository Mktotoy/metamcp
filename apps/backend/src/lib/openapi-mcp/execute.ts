/** Run one compiled tool against the upstream API. */
import type { FetchLike } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

import { openSecret } from "./auth";
import { buildRequest, CallRefused } from "./build-url";
import { encodeBody } from "./encode-body";
import { readResponse, redact } from "./read-response";
import type { CompiledTool, Json, OpenApiServerConfig } from "./types";

const CALL_TIMEOUT_MS = 60_000;

const fail = (text: string): CallToolResult => ({
  content: [{ type: "text", text }],
  isError: true,
});

/** The credential in every form a response or an error could repeat it. */
function secretForms(value: string): string[] {
  const bare = value.replace(/^(Bearer|Basic) /, "");
  return [value, bare, encodeURIComponent(bare)];
}

export async function executeTool(
  cfg: OpenApiServerConfig,
  tool: CompiledTool,
  args: Json,
  fetchImpl: FetchLike,
): Promise<CallToolResult> {
  const auth = cfg.auth && {
    ...cfg.auth,
    value: openSecret(cfg.auth.value),
  };
  const secrets = auth ? secretForms(auth.value) : [];
  try {
    const { url, headers } = buildRequest(cfg.baseUrl, tool, args, auth);
    const encoded = await encodeBody(tool, args.body);
    const response = await fetchImpl(url, {
      method: tool.method,
      headers: {
        accept: "application/json, */*;q=0.5",
        ...headers,
        ...(encoded ? { "content-type": encoded.contentType } : {}),
      },
      body: encoded?.body,
      signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
    });
    return await readResponse(response, secrets);
  } catch (error) {
    if (error instanceof CallRefused) return fail(error.message);
    const reason = error instanceof Error ? error.message : String(error);
    return fail(redact(`Request failed: ${reason}`, secrets));
  }
}
