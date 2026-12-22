/** Compile an operation's request body into the tool's `body` property. */
import { paramSchema } from "./params";
import { toToolSchema } from "./schema";
import { isObject, resolveRef } from "./spec-parse";
import type { CompiledTool, Json } from "./types";

const BODY_BUDGET = 600;
const URLENCODED = "application/x-www-form-urlencoded";
const MULTIPART = "multipart/form-data";

/** How a file is passed to a tool: its content in base64, and its name. */
const FILE_SCHEMA: Json = {
  type: "object",
  properties: {
    filename: { type: "string" },
    mime_type: { type: "string" },
    content_base64: { type: "string" },
  },
  required: ["content_base64"],
};

export type CompiledBody = Pick<
  CompiledTool,
  "bodyRequired" | "bodyType" | "deepFields" | "fileFields"
> & { schema: Json };

const isFile = (s: unknown): boolean =>
  isObject(s) &&
  (s.type === "file" ||
    s.format === "binary" ||
    (typeof s.contentMediaType === "string" && !s.contentEncoding));

/** Swap a form's file fields for FILE_SCHEMA and name them. */
function withFiles(doc: Json, source: unknown, schema: Json): string[] {
  const declared = resolveRef(doc, source);
  if (!isObject(declared) || !isObject(declared.properties)) return [];
  if (!isObject(schema.properties)) return [];
  const files: string[] = [];
  for (const [key, raw] of Object.entries(declared.properties)) {
    const field = resolveRef(doc, raw);
    if (!isObject(field) || !Object.hasOwn(schema.properties, key)) continue;
    const many = field.type === "array" && isFile(resolveRef(doc, field.items));
    if (!many && !isFile(field)) continue;
    files.push(key);
    schema.properties[key] = many
      ? { type: "array", items: FILE_SCHEMA }
      : FILE_SCHEMA;
  }
  return files;
}

/** JSON first, then forms, then whatever the document lists first. */
function pickType(types: string[]): string | undefined {
  const base = (t: string) => t.split(";")[0].trim().toLowerCase();
  return (
    types.find((t) => base(t) === "application/json") ??
    types.find((t) => /[/+]json$/.test(base(t))) ??
    types.find((t) => base(t) === "*/*") ??
    types.find((t) => base(t) === URLENCODED) ??
    types.find((t) => base(t) === MULTIPART) ??
    types[0]
  );
}

function fromRequestBody(doc: Json, rb: Json): CompiledBody | undefined {
  if (!isObject(rb.content)) return undefined;
  const type = pickType(Object.keys(rb.content));
  if (!type) return undefined;
  const media = rb.content[type];
  const source = isObject(media) ? media.schema : undefined;
  const bodyRequired = rb.required === true;
  const base = type.split(";")[0].trim().toLowerCase();
  if (base === "*/*" || /[/+]json$/.test(base)) {
    const schema = toToolSchema(doc, source ?? { type: "object" }, BODY_BUDGET);
    return {
      schema,
      bodyRequired,
      ...(base === "*/*" || base === "application/json"
        ? {}
        : { bodyType: base }),
    };
  }
  if (base === URLENCODED || base === MULTIPART) {
    const schema = toToolSchema(doc, source ?? { type: "object" }, BODY_BUDGET);
    const files = base === MULTIPART ? withFiles(doc, source, schema) : [];
    const encoding = isObject(media) ? media.encoding : undefined;
    const deep = Object.entries(isObject(encoding) ? encoding : {})
      .filter(([, e]) => isObject(e) && e.style === "deepObject")
      .map(([k]) => k);
    return {
      schema,
      bodyRequired,
      bodyType: base,
      ...(deep.length ? { deepFields: deep } : {}),
      ...(files.length ? { fileFields: files } : {}),
    };
  }
  const text = base.startsWith("text/") || /[/+](xml|yaml)$/.test(base);
  return {
    schema: {
      type: "string",
      description: text ? `Raw ${base} text` : `${base} content, in base64`,
    },
    bodyRequired,
    bodyType: base,
  };
}

function fromFormData(doc: Json, op: Json, form: Json[]): CompiledBody {
  const consumes = Array.isArray(op.consumes) ? op.consumes : doc.consumes;
  const files = form
    .filter((p) => p.type === "file")
    .map((p) => String(p.name));
  const multipart =
    files.length > 0 ||
    (Array.isArray(consumes) &&
      consumes.includes(MULTIPART) &&
      !consumes.includes(URLENCODED));
  const required = form.filter((p) => p.required === true).map((p) => p.name);
  const properties = Object.fromEntries(
    form.map((p) => [
      String(p.name),
      p.type === "file" ? FILE_SCHEMA : paramSchema(doc, p),
    ]),
  );
  return {
    schema: {
      type: "object",
      properties,
      ...(required.length ? { required } : {}),
    },
    bodyRequired: required.length > 0,
    bodyType: multipart ? MULTIPART : URLENCODED,
    ...(files.length ? { fileFields: files } : {}),
  };
}

export function compileBody(
  doc: Json,
  op: Json,
  parameters: Json[],
): CompiledBody | undefined {
  const rb = resolveRef(doc, op.requestBody);
  if (isObject(rb)) return fromRequestBody(doc, rb);
  const body = parameters.find((p) => p.in === "body");
  if (body) {
    return {
      schema: toToolSchema(doc, body.schema ?? { type: "object" }, BODY_BUDGET),
      bodyRequired: body.required === true,
    };
  }
  const form = parameters.filter((p) => p.in === "formData");
  return form.length ? fromFormData(doc, op, form) : undefined;
}
