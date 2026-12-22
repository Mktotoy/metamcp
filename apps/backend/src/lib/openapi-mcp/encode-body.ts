/** Write a tool call's `body` in the media type the operation takes. */
import { bracketPairs, CallRefused } from "./build-url";
import { isObject } from "./spec-parse";
import type { CompiledTool, Json } from "./types";

export interface EncodedBody {
  body: string | Uint8Array<ArrayBuffer>;
  contentType: string;
}

const base64 = (s: string) => new Uint8Array(Buffer.from(s, "base64"));

function json(tool: CompiledTool, value: unknown): string {
  // A model sometimes sends an object body already written as JSON text.
  const schema = (tool.inputSchema.properties as Json | undefined)?.body;
  if (typeof value === "string" && isObject(schema) && schema.type !== "string")
    try {
      JSON.parse(value);
      return value;
    } catch {
      // Not JSON text: send it as the string it is.
    }
  return JSON.stringify(value);
}

function formFields(tool: CompiledTool, value: Json): [string, string][] {
  const deep = new Set(tool.deepFields);
  return Object.entries(value).flatMap(([k, v]): [string, string][] => {
    if (Array.isArray(v) && !deep.has(k))
      return v.map((x) => [k, isObject(x) ? JSON.stringify(x) : String(x)]);
    return bracketPairs(k, v);
  });
}

function filePart(key: string, value: unknown): [File] {
  if (!isObject(value) || typeof value.content_base64 !== "string")
    throw new CallRefused(`${key} needs a file: { filename, content_base64 }`);
  return [
    new File([base64(value.content_base64)], String(value.filename ?? key), {
      type: String(value.mime_type ?? "application/octet-stream"),
    }),
  ];
}

async function multipart(
  tool: CompiledTool,
  value: Json,
): Promise<EncodedBody> {
  const files = new Set(tool.fileFields);
  const form = new FormData();
  for (const [k, v] of Object.entries(value)) {
    if (!files.has(k) || v === undefined || v === null) continue;
    for (const item of Array.isArray(v) ? v : [v])
      form.append(k, ...filePart(k, item));
  }
  const rest = Object.entries(value).filter(([k]) => !files.has(k));
  for (const [k, v] of formFields(tool, Object.fromEntries(rest)))
    form.append(k, v);
  // Serialized here because the guarded fetch runs on another undici copy,
  // which would not recognise this FormData class.
  const encoded = new Response(form);
  return {
    body: new Uint8Array(await encoded.arrayBuffer()),
    contentType: encoded.headers.get("content-type") ?? "multipart/form-data",
  };
}

export async function encodeBody(
  tool: CompiledTool,
  value: unknown,
): Promise<EncodedBody | undefined> {
  if (!tool.hasBody) return undefined;
  if (value === undefined || value === null) {
    if (tool.bodyRequired)
      throw new CallRefused("Missing required parameter: body");
    return undefined;
  }
  const type = tool.bodyType ?? "application/json";
  if (/[/+]json$/.test(type))
    return { body: json(tool, value), contentType: type };
  const isForm =
    type === "application/x-www-form-urlencoded" ||
    type === "multipart/form-data";
  if (isForm) {
    if (!isObject(value)) throw new CallRefused("body must be an object");
    if (type === "multipart/form-data") return multipart(tool, value);
    return {
      body: new URLSearchParams(formFields(tool, value)).toString(),
      contentType: type,
    };
  }
  if (typeof value !== "string") throw new CallRefused("body must be a string");
  const text = type.startsWith("text/") || /[/+](xml|yaml)$/.test(type);
  return { body: text ? value : base64(value), contentType: type };
}
