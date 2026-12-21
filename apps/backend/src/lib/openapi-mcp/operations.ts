/**
 * Compile the operations of a parsed OpenAPI 3 / Swagger 2 document into MCP
 * tool definitions: one tool per operation, path/query/header parameters as
 * top-level properties and a JSON request body as `body`.
 */
import { deref } from "./spec-parse";
import type { CompiledParam, CompiledTool, OperationSummary } from "./types";

type Json = Record<string, unknown>;

const METHODS = ["get", "post", "put", "patch", "delete", "head", "options"];
const MAX_DESCRIPTION = 1000;

const str = (v: unknown): string => (typeof v === "string" ? v : "");

function toolName(op: Json, method: string, path: string): string {
  const base = str(op.operationId) || `${method}_${path}`;
  const clean = base
    .replace(/[^a-zA-Z0-9_-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
  return (clean || method).slice(0, 60);
}

function paramSchema(p: Json): Json {
  if (p.schema && typeof p.schema === "object")
    return { ...(p.schema as Json) };
  // Swagger 2: the type lives on the parameter itself.
  const out: Json = {};
  for (const k of ["type", "format", "enum", "items", "default"]) {
    if (p[k] !== undefined) out[k] = p[k];
  }
  return Object.keys(out).length ? out : { type: "string" };
}

function bodySchema(op: Json, params: Json[]): Json | undefined {
  const rb = op.requestBody as Json | undefined;
  if (rb?.content && typeof rb.content === "object") {
    const content = rb.content as Json;
    const json =
      (content["application/json"] as Json | undefined) ??
      Object.entries(content).find(([t]) => t.includes("json"))?.[1];
    const schema = (json as Json | undefined)?.schema as Json | undefined;
    return schema ?? { type: "object" };
  }
  const swaggerBody = params.find((p) => p.in === "body");
  return swaggerBody
    ? ((swaggerBody.schema as Json) ?? { type: "object" })
    : undefined;
}

function compileOne(
  doc: Json,
  method: string,
  path: string,
  pathItem: Json,
): CompiledTool {
  const op = deref(doc, pathItem[method]) as Json;
  const shared = (deref(doc, pathItem.parameters ?? []) as Json[]) ?? [];
  const own = (op.parameters as Json[] | undefined) ?? [];
  // An operation-level parameter overrides a path-level one of the same name+in.
  const merged = new Map<string, Json>();
  for (const p of [...shared, ...own])
    merged.set(`${str(p.in)}:${str(p.name)}`, p);
  const all = [...merged.values()];

  const properties: Json = {};
  const required: string[] = [];
  const params: CompiledParam[] = [];
  for (const p of all) {
    const where = str(p.in);
    if (where !== "path" && where !== "query" && where !== "header") continue;
    let key = str(p.name);
    if (!key || properties[key] !== undefined || key === "body")
      key = `${where}_${key}`;
    const schema = paramSchema(p);
    if (p.description) schema.description = str(p.description);
    properties[key] = schema;
    const isRequired = where === "path" || p.required === true;
    if (isRequired) required.push(key);
    params.push({ key, name: str(p.name), in: where, required: isRequired });
  }
  const body = bodySchema(op, all);
  const bodyRequired =
    body !== undefined &&
    (op.requestBody as Json | undefined)?.required === true;
  if (body) {
    properties.body = body;
    if (bodyRequired) required.push("body");
  }
  const text = [str(op.summary), str(op.description)]
    .filter(Boolean)
    .join("\n\n");
  return {
    name: toolName(op, method, path),
    description:
      `${method.toUpperCase()} ${path}${text ? `\n\n${text}` : ""}`.slice(
        0,
        MAX_DESCRIPTION,
      ),
    method: method.toUpperCase(),
    path,
    params,
    hasBody: body !== undefined,
    bodyRequired,
    inputSchema: {
      type: "object",
      properties,
      ...(required.length ? { required } : {}),
    },
  };
}

/** Every operation of the document, as tools with unique names. */
export function compileTools(doc: Json): CompiledTool[] {
  const tools: CompiledTool[] = [];
  const seen = new Map<string, number>();
  for (const [path, item] of Object.entries(doc.paths as Json)) {
    if (!item || typeof item !== "object") continue;
    for (const method of METHODS) {
      if (!(item as Json)[method]) continue;
      const tool = compileOne(doc, method, path, item as Json);
      const n = seen.get(tool.name) ?? 0;
      seen.set(tool.name, n + 1);
      if (n > 0) tool.name = `${tool.name.slice(0, 56)}_${n + 1}`;
      tools.push(tool);
    }
  }
  return tools;
}

export const summarize = (tools: CompiledTool[]): OperationSummary[] =>
  tools.map((t) => ({
    name: t.name,
    method: t.method,
    path: t.path,
    summary:
      t.description.split("\n\n")[1]?.split("\n")[0]?.slice(0, 200) ?? "",
  }));
