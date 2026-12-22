/** Compile an operation's parameters into top-level tool properties. */
import { toToolSchema } from "./schema";
import { isObject, resolveRef } from "./spec-parse";
import type { CompiledParam, Json, ParamLocation, ParamStyle } from "./types";

const PARAM_BUDGET = 120;
const LOCATIONS = new Set(["path", "query", "header", "cookie"]);

/**
 * Header parameters a document may not hand to the model. OpenAPI says the
 * first three are to be ignored; the credential comes from the server's own
 * configuration, and the rest belong to the HTTP client.
 */
const RESERVED_HEADERS = new Set([
  "accept",
  "content-type",
  "authorization",
  "cookie",
  "host",
  "connection",
  "content-length",
  "transfer-encoding",
  "proxy-authorization",
]);

const str = (v: unknown): string => (typeof v === "string" ? v : "");

/** Every parameter that applies, the operation's own winning over the path's. */
export function mergedParameters(doc: Json, item: Json, op: Json): Json[] {
  const merged = new Map<string, Json>();
  for (const list of [item.parameters, op.parameters]) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      const p = resolveRef(doc, raw);
      if (isObject(p) && p.name) merged.set(`${str(p.in)}:${str(p.name)}`, p);
    }
  }
  return [...merged.values()];
}

/** A property name every model provider accepts, unique within the tool. */
function propertyKey(name: string, where: string, taken: Json): string {
  const clean = (s: string) =>
    s.replace(/[^a-zA-Z0-9_.-]+/g, "_").slice(0, 60) || "param";
  let key = clean(name.replace(/\[\]$/, ""));
  if (key === "body" || Object.hasOwn(taken, key))
    key = clean(`${where}_${key}`);
  for (let n = 2; Object.hasOwn(taken, key); n += 1)
    key = `${key.slice(0, 56)}_${n}`;
  return key;
}

function styleOf(doc: Json, p: Json, where: ParamLocation): ParamStyle {
  if (isObject(p.content)) return "json";
  if (doc.swagger) {
    const f = str(p.collectionFormat);
    return f === "multi" || f === "ssv" || f === "tsv" || f === "pipes"
      ? f
      : "csv";
  }
  if (where !== "query") return "csv";
  if (p.style === "deepObject") return "deepObject";
  if (p.explode === true) return "multi";
  if (p.style === "spaceDelimited") return "ssv";
  if (p.style === "pipeDelimited") return "pipes";
  return p.explode === false ? "csv" : "multi";
}

/** The parameter's schema, wherever its version of the format puts it. */
export function paramSchema(doc: Json, p: Json): Json {
  const media = isObject(p.content) ? Object.values(p.content)[0] : undefined;
  // Swagger 2 puts the type on the parameter itself.
  const source = p.schema ?? (isObject(media) ? media.schema : undefined) ?? p;
  const { required: _flag, ...rest } = isObject(source) ? source : {};
  const schema = toToolSchema(doc, source === p ? rest : source, PARAM_BUDGET);
  if (!Object.keys(schema).length) schema.type = "string";
  if (str(p.description)) schema.description = str(p.description).slice(0, 500);
  return schema;
}

export function compileParams(doc: Json, all: Json[]) {
  const properties: Json = {};
  const required: string[] = [];
  const params: CompiledParam[] = [];
  for (const p of all) {
    const where = str(p.in) as ParamLocation;
    const name = str(p.name);
    if (!LOCATIONS.has(where)) continue;
    if (where === "header" && RESERVED_HEADERS.has(name.toLowerCase()))
      continue;
    const key = propertyKey(name, where, properties);
    properties[key] = paramSchema(doc, p);
    const isRequired = where === "path" || p.required === true;
    if (isRequired) required.push(key);
    const style = styleOf(doc, p, where);
    params.push({
      key,
      name,
      in: where,
      required: isRequired,
      ...(style === "multi" ? {} : { style }),
    });
  }
  return { properties, required, params };
}
