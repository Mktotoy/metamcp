/**
 * Turn an OpenAPI/Swagger document (JSON or YAML text) into a plain object
 * with its local `$ref`s inlined.
 *
 * Only document-local references (`#/...`) are followed: a remote `$ref`
 * would make the gateway fetch arbitrary URLs named by the document. A cycle
 * or a reference deeper than MAX_DEPTH is cut and replaced by a permissive
 * object schema, so a recursive model still yields a usable tool.
 */
import yaml from "js-yaml";

type Json = Record<string, unknown>;

const MAX_DEPTH = 12;
const CUT: Json = { type: "object", description: "(recursive schema)" };

export function parseSpecText(text: string): Json {
  const trimmed = text.trim();
  if (!trimmed) throw new Error("The document is empty");
  let parsed: unknown;
  try {
    parsed = trimmed.startsWith("{")
      ? JSON.parse(trimmed)
      : yaml.load(trimmed, { schema: yaml.JSON_SCHEMA });
  } catch {
    throw new Error("The document is neither valid JSON nor valid YAML");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("The document is not an object");
  }
  const doc = parsed as Json;
  if (!doc.openapi && !doc.swagger) {
    throw new Error("Not an OpenAPI or Swagger document");
  }
  if (!doc.paths || typeof doc.paths !== "object") {
    throw new Error("The document has no paths");
  }
  return doc;
}

function pointer(doc: Json, ref: string): unknown {
  if (!ref.startsWith("#/")) return undefined;
  let node: unknown = doc;
  for (const raw of ref.slice(2).split("/")) {
    const part = raw.replace(/~1/g, "/").replace(/~0/g, "~");
    if (!node || typeof node !== "object") return undefined;
    node = (node as Json)[part];
  }
  return node;
}

/** Return `value` with every local `$ref` replaced by its target. */
export function deref(
  doc: Json,
  value: unknown,
  stack: string[] = [],
): unknown {
  if (Array.isArray(value)) return value.map((v) => deref(doc, v, stack));
  if (!value || typeof value !== "object") return value;
  const obj = value as Json;
  if (typeof obj.$ref === "string") {
    const ref = obj.$ref;
    if (stack.includes(ref) || stack.length >= MAX_DEPTH) return { ...CUT };
    const target = pointer(doc, ref);
    if (target === undefined) return { type: "object" };
    return deref(doc, target, [...stack, ref]);
  }
  const out: Json = {};
  for (const [k, v] of Object.entries(obj)) out[k] = deref(doc, v, stack);
  return out;
}
