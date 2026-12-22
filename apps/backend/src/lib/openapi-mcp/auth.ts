/** The upstream credential: how it is typed, sealed, and kept off the tools. */
import { getTokenKek } from "@/lib/m365/config";
import { decryptRefreshToken, encryptRefreshToken } from "@/lib/m365/crypto";

import { isObject, resolveRef } from "./spec-parse";
import type { AuthKind, CompiledTool, Json, UpstreamAuth } from "./types";

const PREFIX = "enc:v1:";
const CONTEXT = "metamcp.openapi_upstream_auth";

export function sealSecret(plaintext: string): string {
  const kek = getTokenKek();
  if (!kek) {
    throw new Error("M365_TOKEN_KEK must be set to store an API credential");
  }
  return PREFIX + encryptRefreshToken(plaintext, kek.kek, kek.kekId, CONTEXT);
}

export function openSecret(stored: string): string {
  if (!stored.startsWith(PREFIX)) return stored;
  const kek = getTokenKek();
  if (!kek)
    throw new Error(
      "API credential is encrypted but M365_TOKEN_KEK is not set",
    );
  return decryptRefreshToken(stored.slice(PREFIX.length), kek.kek, CONTEXT);
}

export interface AuthInput {
  kind: AuthKind;
  name?: string;
  value: string;
}

/** What the admin typed, as the sealed header or query parameter to send. */
export function toUpstreamAuth({ kind, name, value }: AuthInput): UpstreamAuth {
  const secret = value.trim();
  if (kind === "bearer") {
    const token = secret.replace(/^bearer\s+/i, "");
    return {
      kind,
      in: "header",
      name: "Authorization",
      value: sealSecret(`Bearer ${token}`),
    };
  }
  if (kind === "basic") {
    const encoded = Buffer.from(secret).toString("base64");
    return {
      kind,
      in: "header",
      name: "Authorization",
      value: sealSecret(`Basic ${encoded}`),
    };
  }
  return {
    kind,
    in: kind,
    name: name?.trim() ?? "",
    value: sealSecret(secret),
  };
}

/**
 * The tool without the parameter the gateway fills with the credential: the
 * model neither needs it nor may set it.
 */
export function withoutAuthParam(
  tool: CompiledTool,
  auth: UpstreamAuth | undefined,
): CompiledTool {
  const same = (name: string) =>
    auth?.in === "header"
      ? name.toLowerCase() === auth.name.toLowerCase()
      : name === auth?.name;
  const hidden = tool.params.filter((p) => p.in === auth?.in && same(p.name));
  if (!hidden.length) return tool;
  const keys = new Set(hidden.map((p) => p.key));
  const { properties, required, ...rest } = tool.inputSchema;
  const kept = ((required as string[] | undefined) ?? []).filter(
    (k) => !keys.has(k),
  );
  return {
    ...tool,
    params: tool.params.filter((p) => !keys.has(p.key)),
    inputSchema: {
      ...rest,
      properties: Object.fromEntries(
        Object.entries(properties as Json).filter(([k]) => !keys.has(k)),
      ),
      ...(kept.length ? { required: kept } : {}),
    },
  };
}

function kindOf(scheme: Json): { kind: AuthKind; name?: string } | undefined {
  const type = scheme.type;
  if (type === "basic") return { kind: "basic" };
  if (type === "http")
    return { kind: scheme.scheme === "basic" ? "basic" : "bearer" };
  if (type === "oauth2" || type === "openIdConnect") return { kind: "bearer" };
  if (type !== "apiKey" || typeof scheme.name !== "string") return undefined;
  if (scheme.in !== "header" && scheme.in !== "query") return undefined;
  // Swagger 2 has no bearer type: documents spell it as this header.
  return scheme.in === "header" && scheme.name.toLowerCase() === "authorization"
    ? { kind: "bearer" }
    : { kind: scheme.in, name: scheme.name };
}

/** The credential the document asks for, to prefill the form. */
export function suggestAuth(doc: Json) {
  const components = isObject(doc.components) ? doc.components : {};
  const schemes = components.securitySchemes ?? doc.securityDefinitions;
  if (!isObject(schemes)) return undefined;
  const wanted = (Array.isArray(doc.security) ? doc.security : [])
    .filter(isObject)
    .flatMap((s) => Object.keys(s));
  for (const name of [...wanted, ...Object.keys(schemes)]) {
    const scheme = resolveRef(doc, schemes[name]);
    const found = isObject(scheme) ? kindOf(scheme) : undefined;
    if (found) return found;
  }
  return undefined;
}
