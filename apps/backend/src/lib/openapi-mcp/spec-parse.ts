/**
 * Turn an OpenAPI/Swagger document (JSON or YAML text) into a plain object,
 * and follow its references.
 *
 * Only document-local references (`#/...`) are followed: a remote `$ref`
 * would make the gateway fetch arbitrary URLs named by the document.
 */
import yaml from "js-yaml";

import type { Json } from "./types";

const MAX_REF_CHAIN = 16;

export const isObject = (v: unknown): v is Json =>
  !!v && typeof v === "object" && !Array.isArray(v);

export function parseSpecText(text: string): Json {
  const trimmed = text.replace(/^\uFEFF/, "").trim();
  if (!trimmed) throw new Error("The document is empty");
  let parsed: unknown;
  try {
    parsed = trimmed.startsWith("{")
      ? JSON.parse(trimmed)
      : yaml.load(trimmed, { schema: yaml.JSON_SCHEMA });
  } catch {
    throw new Error("The document is neither valid JSON nor valid YAML");
  }
  if (!isObject(parsed)) throw new Error("The document is not an object");
  if (!parsed.openapi && !parsed.swagger) {
    throw new Error("Not an OpenAPI or Swagger document");
  }
  if (!isObject(parsed.paths)) throw new Error("The document has no paths");
  return parsed;
}

export function pointer(doc: Json, ref: string): unknown {
  if (!ref.startsWith("#/")) return undefined;
  let node: unknown = doc;
  for (const raw of ref.slice(2).split("/")) {
    let part = raw;
    try {
      part = decodeURIComponent(raw);
    } catch {
      // Not percent-encoded: use it as written.
    }
    part = part.replace(/~1/g, "/").replace(/~0/g, "~");
    if (!node || typeof node !== "object" || !Object.hasOwn(node, part))
      return undefined;
    node = (node as Json)[part];
  }
  return node;
}

/**
 * Follow `value` while it is a reference and return what it finally names,
 * without looking inside. Undefined when the target is missing or remote.
 */
export function resolveRef(doc: Json, value: unknown): unknown {
  let node = value;
  for (let i = 0; i < MAX_REF_CHAIN; i += 1) {
    if (!isObject(node) || typeof node.$ref !== "string") return node;
    node = pointer(doc, node.$ref);
  }
  return undefined;
}
