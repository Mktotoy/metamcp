/**
 * Shapes shared by the OpenAPI to MCP bridge.
 *
 * A server built from an OpenAPI (or Swagger 2) document is stored as an
 * ordinary STREAMABLE_HTTP row that points at this backend's own
 * `/openapi-mcp/<id>/mcp` route. What the route needs to serve it, the
 * compiled tools, the upstream base URL and the upstream credential, rides in
 * the row's `env` (see `config.ts`), so no schema change is needed.
 */

export type ParamLocation = "path" | "query" | "header";

export interface CompiledParam {
  /** Property name in the tool's input schema. */
  key: string;
  /** Name sent upstream. */
  name: string;
  in: ParamLocation;
  required: boolean;
}

export interface CompiledTool {
  name: string;
  description: string;
  method: string;
  path: string;
  params: CompiledParam[];
  /** Set when the operation takes a JSON body, exposed as `body`. */
  bodyRequired?: boolean;
  hasBody: boolean;
  inputSchema: Record<string, unknown>;
}

export type UpstreamAuth = {
  in: "header" | "query";
  name: string;
  /** Sealed (`enc:v1:`) when a KEK is configured. */
  value: string;
};

export interface OpenApiServerConfig {
  id: string;
  baseUrl: string;
  tools: CompiledTool[];
  auth?: UpstreamAuth;
}

export interface OperationSummary {
  name: string;
  method: string;
  path: string;
  summary: string;
}
