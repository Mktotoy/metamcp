/**
 * Rewrite a schema of the document as a self-contained JSON Schema (2020-12)
 * a model provider accepts as a tool input.
 *
 * Real documents share large models through `$ref`, and inlining them all can
 * grow without bound (one Stripe operation is enough to exhaust the process
 * memory). So the copy has a node budget: references are followed to a depth
 * that shrinks until the result fits, which keeps the first levels complete
 * and cuts evenly below. Only known keywords are copied, which drops the
 * OpenAPI-only ones (`example`, `xml`, `x-*`) and translates the OpenAPI 3.0
 * forms JSON Schema refuses (`nullable`, boolean `exclusiveMinimum`).
 */
import { isObject, pointer } from "./spec-parse";
import type { Json } from "./types";

const DEPTHS = [10, 6, 4, 3, 2, 1, 0];
const MAX_NESTING = 40;
const MAX_DESCRIPTION = 500;

const COPIED = [
  "type",
  "format",
  "enum",
  "const",
  "default",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  "minLength",
  "maxLength",
  "minItems",
  "maxItems",
  "uniqueItems",
  "minProperties",
  "maxProperties",
];
const LISTS = ["allOf", "anyOf", "oneOf", "prefixItems"];
const SINGLES = ["items", "additionalProperties", "not"];

class BudgetExceeded extends Error {}

interface Walk {
  doc: Json;
  maxRefs: number;
  left: number;
}

const spend = (w: Walk, n = 1) => {
  w.left -= n;
  if (w.left < 0) throw new BudgetExceeded();
};

/** What stands for a schema that is not followed further. */
function cut(target: unknown): Json {
  const type = isObject(target) ? target.type : undefined;
  return {
    ...(typeof type === "string" && type !== "file" ? { type } : {}),
    description: "(details omitted: recursive or too deep)",
  };
}

function fixOpenApi30(out: Json, src: Json): void {
  for (const [flag, bound] of [
    ["exclusiveMinimum", "minimum"],
    ["exclusiveMaximum", "maximum"],
  ]) {
    if (typeof out[flag] !== "boolean") continue;
    if (out[flag] && typeof out[bound] === "number") {
      out[flag] = out[bound];
      delete out[bound];
    } else delete out[flag];
  }
  if (out.type === "file") out.type = "string";
  if (src.nullable === true && typeof out.type === "string") {
    out.type = [out.type, "null"];
    if (Array.isArray(out.enum) && !out.enum.includes(null))
      out.enum = [...out.enum, null];
  }
}

function properties(w: Walk, src: Json, out: Json, refs: string[], n: number) {
  if (!isObject(src.properties)) return;
  const props: Json = {};
  const skipped = new Set<string>();
  for (const [key, value] of Object.entries(src.properties)) {
    // The API sets a readOnly field itself; sending it is at best ignored.
    if (isObject(value) && value.readOnly === true) skipped.add(key);
    else props[key] = walk(w, value, refs, n + 1);
  }
  out.properties = props;
  if (!Array.isArray(src.required)) return;
  const required = src.required.filter(
    (k) => typeof k === "string" && !skipped.has(k),
  );
  if (required.length) out.required = [...new Set(required)];
}

function walk(
  w: Walk,
  node: unknown,
  refs: string[],
  nesting: number,
): unknown {
  spend(w);
  if (typeof node === "boolean") return node;
  if (!isObject(node)) return {};
  if (nesting > MAX_NESTING) return cut(node);
  if (typeof node.$ref === "string") {
    const target = pointer(w.doc, node.$ref);
    const out =
      refs.includes(node.$ref) || refs.length >= w.maxRefs
        ? cut(target)
        : walk(w, target, [...refs, node.$ref], nesting + 1);
    return typeof node.description === "string" && isObject(out)
      ? { ...out, description: node.description.slice(0, MAX_DESCRIPTION) }
      : out;
  }
  const out: Json = {};
  for (const k of COPIED) if (node[k] !== undefined) out[k] = node[k];
  if (Array.isArray(out.enum)) spend(w, Math.ceil(out.enum.length / 4));
  else delete out.enum;
  if (out.default !== null && typeof out.default === "object")
    delete out.default;
  fixOpenApi30(out, node);
  if (typeof node.description === "string" && node.description)
    out.description = node.description.slice(0, MAX_DESCRIPTION);
  properties(w, node, out, refs, nesting);
  for (const k of LISTS) {
    const list = node[k];
    if (Array.isArray(list) && list.length)
      out[k] = list.map((s) => walk(w, s, refs, nesting + 1));
  }
  for (const k of SINGLES)
    if (isObject(node[k]) || typeof node[k] === "boolean")
      out[k] = walk(w, node[k], refs, nesting + 1);
  return out;
}

/** `schema` as a self-contained object schema of at most `budget` nodes. */
export function toToolSchema(doc: Json, schema: unknown, budget: number): Json {
  for (const maxRefs of DEPTHS) {
    try {
      const out = walk({ doc, maxRefs, left: budget }, schema, [], 0);
      return isObject(out) ? out : {};
    } catch (error) {
      if (!(error instanceof BudgetExceeded)) throw error;
    }
  }
  return cut(isObject(schema) ? schema : undefined);
}
