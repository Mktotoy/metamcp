/**
 * The upstream base URL a document declares: OpenAPI 3 `servers[0]` (with its
 * variables' defaults, resolved against the document's own URL when relative)
 * or Swagger 2 `schemes`/`host`/`basePath`.
 */
type Json = Record<string, unknown>;

export function declaredBaseUrl(
  doc: Json,
  specUrl?: string,
): string | undefined {
  const servers = doc.servers as Json[] | undefined;
  if (
    Array.isArray(servers) &&
    servers[0] &&
    typeof servers[0].url === "string"
  ) {
    let url = servers[0].url as string;
    const vars = (servers[0].variables as Json | undefined) ?? {};
    for (const [name, v] of Object.entries(vars)) {
      const def = (v as Json)?.default;
      if (typeof def === "string") url = url.replaceAll(`{${name}}`, def);
    }
    try {
      return new URL(url, specUrl).toString().replace(/\/$/, "");
    } catch {
      return undefined;
    }
  }
  if (doc.swagger) {
    const schemes = doc.schemes as string[] | undefined;
    const host = typeof doc.host === "string" ? doc.host : undefined;
    const basePath = typeof doc.basePath === "string" ? doc.basePath : "";
    const origin = host
      ? `${schemes?.includes("https") || !schemes?.length ? "https" : schemes[0]}://${host}`
      : specUrl
        ? new URL(specUrl).origin
        : undefined;
    return origin ? `${origin}${basePath}`.replace(/\/$/, "") : undefined;
  }
  return specUrl ? new URL(specUrl).origin : undefined;
}
