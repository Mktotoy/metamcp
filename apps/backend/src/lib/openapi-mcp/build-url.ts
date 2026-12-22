/** Write a tool call's parameters into the URL and headers it is sent with. */
import type { CompiledParam, CompiledTool, Json, ParamStyle } from "./types";

const SEPARATORS: Partial<Record<ParamStyle, string>> = {
  csv: ",",
  ssv: " ",
  tsv: "\t",
  pipes: "|",
};

/** A refusal whose text is written for the model that made the call. */
export class CallRefused extends Error {}

const scalar = (v: unknown): string =>
  v !== null && typeof v === "object" ? JSON.stringify(v) : String(v);

/** `{a: {b: 1}}` as `name[a][b]=1`, the form PHP, Rails and Stripe read. */
export function bracketPairs(name: string, value: unknown): [string, string][] {
  if (value === undefined || value === null) return [];
  if (typeof value !== "object") return [[name, String(value)]];
  return Object.entries(value).flatMap(([k, v]) =>
    bracketPairs(`${name}[${k}]`, v),
  );
}

function pairs(p: CompiledParam, value: unknown): [string, string][] {
  const style = p.style ?? "multi";
  if (value === null || typeof value !== "object" || style === "json")
    return [[p.name, scalar(value)]];
  if (style === "deepObject") return bracketPairs(p.name, value);
  const separator = SEPARATORS[style];
  if (Array.isArray(value)) {
    return separator
      ? [[p.name, value.map(scalar).join(separator)]]
      : value.map((v) => [p.name, scalar(v)]);
  }
  const entries = Object.entries(value).map(
    ([k, v]) => [k, scalar(v)] as [string, string],
  );
  return separator ? [[p.name, entries.flat().join(separator)]] : entries;
}

const joined = (p: CompiledParam, value: unknown) =>
  pairs({ ...p, style: p.style ?? "csv" }, value)[0]?.[1] ?? "";

const isDotSegment = (segment: string): boolean =>
  /^(\.|%2e){1,2}$/i.test(segment);

/**
 * Join base URL and path, refusing a path that leaves the chosen route.
 *
 * URL parsing resolves `.` and `..` segments, so a parameter valued `..`
 * turns `/users/{id}/notes` into `/notes`: a route the admin did not expose,
 * called with the server's credential.
 */
function joinUrl(
  baseUrl: string,
  path: string,
  query: URLSearchParams,
): string {
  const [pathname, literalQuery] = path.split("#")[0].split("?", 2);
  if (pathname.split(/[/\\]/).some(isDotSegment))
    throw new CallRefused("A path parameter cannot be '.' or '..'");
  const url = new URL(baseUrl.replace(/\/+$/, "") + pathname);
  const all = new URLSearchParams(literalQuery);
  for (const [k, v] of query) all.append(k, v);
  url.search = all.toString();
  return url.toString();
}

export function buildRequest(
  baseUrl: string,
  tool: CompiledTool,
  args: Json,
  auth?: { in: "header" | "query"; name: string; value: string },
): { url: string; headers: Record<string, string> } {
  let path = tool.path;
  const query = new URLSearchParams();
  const headers: Record<string, string> = {};
  const cookies: string[] = [];
  for (const p of tool.params) {
    const value = args[p.key];
    if (value === undefined || value === null || value === "") {
      if (p.required)
        throw new CallRefused(`Missing required parameter: ${p.key}`);
      continue;
    }
    if (p.in === "path")
      path = path
        .split(`{${p.name}}`)
        .join(encodeURIComponent(joined(p, value)));
    else if (p.in === "header")
      headers[p.name.toLowerCase()] = joined(p, value);
    else if (p.in === "cookie")
      cookies.push(`${p.name}=${encodeURIComponent(joined(p, value))}`);
    else for (const [k, v] of pairs(p, value)) query.append(k, v);
  }
  if (cookies.length) headers.cookie = cookies.join("; ");
  // Last, so no argument can replace the configured credential.
  if (auth?.in === "header") headers[auth.name.toLowerCase()] = auth.value;
  if (auth?.in === "query") query.set(auth.name, auth.value);
  return { url: joinUrl(baseUrl, path, query), headers };
}
