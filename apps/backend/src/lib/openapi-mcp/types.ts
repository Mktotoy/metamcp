/**
 * Shapes shared by the OpenAPI to MCP bridge.
 *
 * A server built from an OpenAPI (or Swagger 2) document is stored as an
 * ordinary STREAMABLE_HTTP row that points at this backend's own
 * `/openapi-mcp/<id>/mcp` route. What the route needs to serve it, the
 * compiled tools, the upstream base URL and the upstream credential, rides in
 * the row's `env` (see `config.ts`), so no schema change is needed.
 */

export type Json = Record<string, unknown>;

export type ParamLocation = "path" | "query" | "header" | "cookie";

/**
 * How an array or object value is written. `multi` (the default) repeats the
 * name, the delimited ones join, `deepObject` writes `name[key]=value`.
 */
export type ParamStyle =
  | "multi"
  | "csv"
  | "ssv"
  | "tsv"
  | "pipes"
  | "deepObject"
  | "json";

export interface CompiledParam {
  /** Property name in the tool's input schema. */
  key: string;
  /** Name sent upstream. */
  name: string;
  in: ParamLocation;
  required: boolean;
  style?: ParamStyle;
}

export interface CompiledTool {
  name: string;
  description: string;
  method: string;
  path: string;
  params: CompiledParam[];
  /** Set when the operation takes a body, exposed as `body`. */
  hasBody: boolean;
  bodyRequired?: boolean;
  /** Media type sent upstream; JSON when absent. */
  bodyType?: string;
  /** Form fields written as `field[key]=value`. */
  deepFields?: string[];
  /** Multipart fields that carry a file. */
  fileFields?: string[];
  inputSchema: Json;
}

export type AuthKind = "bearer" | "basic" | "header" | "query";

export type UpstreamAuth = {
  /** What the admin chose, so the edit form can show it again. */
  kind?: AuthKind;
  in: "header" | "query";
  name: string;
  /** Sealed (`enc:v1:`) with the token KEK. */
  value: string;
};

export interface OpenApiServerConfig {
  id: string;
  baseUrl: string;
  /** Where the document came from, absent when it was pasted. */
  specUrl?: string;
  tools: CompiledTool[];
  auth?: UpstreamAuth;
}

export interface OperationSummary {
  name: string;
  method: string;
  path: string;
  summary: string;
  /** Rough context cost of the tool definition for a model. */
  tokens: number;
}
