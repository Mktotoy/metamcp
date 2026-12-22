/**
 * Compile the operations of a parsed OpenAPI 3 / Swagger 2 document into MCP
 * tool definitions: one tool per operation, its parameters as top-level
 * properties and its request body as `body`.
 */
import { compileBody } from "./body";
import { compileParams, mergedParameters } from "./params";
import { isObject, resolveRef } from "./spec-parse";
import type { CompiledTool, Json, OperationSummary } from "./types";

const METHODS = ["get", "post", "put", "patch", "delete", "head", "options"];
const MAX_DESCRIPTION = 1000;
const MAX_NAME = 60;

const str = (v: unknown): string => (typeof v === "string" ? v : "");

function toolName(op: Json, method: string, path: string): string {
  const clean = (s: string) =>
    s
      .replace(/[^a-zA-Z0-9_-]+/g, "_")
      .replace(/_+/g, "_")
      .replace(/^_|_$/g, "");
  return (
    clean(str(op.operationId)) ||
    clean(`${method}_${path}`) ||
    method
  ).slice(0, MAX_NAME);
}

function compileOne(
  doc: Json,
  method: string,
  path: string,
  item: Json,
  op: Json,
): CompiledTool {
  const all = mergedParameters(doc, item, op);
  const { properties, required, params } = compileParams(doc, all);
  const body = compileBody(doc, op, all);
  const { schema: bodySchema, ...bodyInfo } = body ?? {};
  if (bodySchema) {
    properties.body = bodySchema;
    if (body?.bodyRequired) required.push("body");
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
    ...bodyInfo,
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
  const taken = new Set<string>();
  for (const [path, raw] of Object.entries(doc.paths as Json)) {
    const item = resolveRef(doc, raw);
    if (!isObject(item)) continue;
    for (const method of METHODS) {
      const op = resolveRef(doc, item[method]);
      if (!isObject(op)) continue;
      const tool = compileOne(doc, method, path, item, op);
      const base = tool.name;
      for (let n = 2; taken.has(tool.name); n += 1)
        tool.name = `${base.slice(0, MAX_NAME - 5)}_${n}`;
      taken.add(tool.name);
      tools.push(tool);
    }
  }
  return tools;
}

/** True when a path is described in another file, which is never fetched. */
export const hasRemotePaths = (doc: Json): boolean =>
  Object.values(doc.paths as Json).some(
    (p) =>
      isObject(p) && typeof p.$ref === "string" && !p.$ref.startsWith("#/"),
  );

export const summarize = (tools: CompiledTool[]): OperationSummary[] =>
  tools.map((t) => ({
    name: t.name,
    method: t.method,
    path: t.path,
    summary:
      t.description.split("\n\n")[1]?.split("\n")[0]?.slice(0, 200) ?? "",
    tokens: Math.ceil(
      (t.name.length +
        t.description.length +
        JSON.stringify(t.inputSchema).length) /
        4,
    ),
  }));
