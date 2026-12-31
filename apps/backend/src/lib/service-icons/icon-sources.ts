import { isIP } from "node:net";

import type { CatalogEntry } from "@repo/zod-types";

import { FEATURED_SERVICES } from "../mcp-catalog/featured";
import type { IconSource } from "./fetch-icon";
import type { ServerIdentity } from "./server-identity";

/**
 * Hosts whose subdomains belong to different customers: their own icon is the
 * host's, not the service's. Country suffixes are handled apart.
 */
const SHARED_HOSTS =
  /^(?:workers\.dev|pages\.dev|vercel\.app|netlify\.app|github\.io|run\.app|web\.app|fly\.dev|onrender\.com|railway\.app|herokuapp\.com|azurewebsites\.net|amazonaws\.com|googleapis\.com|ngrok\.(?:io|app|dev)|ts\.net|duckdns\.org|nip\.io|sslip\.io)$/;
const COUNTRY_SUFFIX = /^(?:com?|org|net|gov|ac|edu)\.[a-z]{2}$/;

const LOOPBACK = /^(?:localhost|127\.\d+\.\d+\.\d+|\[::1\])$/;

const parse = (url: string | null | undefined): URL | null => {
  try {
    return url ? new URL(url) : null;
  } catch {
    return null;
  }
};

/** `mcp.example.com` to `example.com`, or null when that is another site. */
export function parentSite(url: URL): string | null {
  const host = url.hostname;
  const parent = host.slice(host.indexOf(".") + 1);
  if (
    isIP(host.replace(/^\[|\]$/g, "")) ||
    !host.includes(".") ||
    !parent.includes(".") ||
    COUNTRY_SUFFIX.test(parent) ||
    SHARED_HOSTS.test(parent)
  ) {
    return null;
  }
  return `https://${parent}`;
}

const featuredSites = new Map(
  FEATURED_SERVICES.map(({ url, websiteUrl }) => [
    new URL(url).hostname,
    websiteUrl,
  ]),
);

/** The site of a service, seen from the address of its MCP server. */
function sitesOf(serverUrl: URL): IconSource[] {
  const known = featuredSites.get(serverUrl.hostname);
  const parent = parentSite(serverUrl);
  return [
    ...(known ? [{ kind: "site" as const, url: known }] : []),
    { kind: "site", url: serverUrl.origin, allowPrivate: true },
    ...(parent ? [{ kind: "site" as const, url: parent }] : []),
  ];
}

const isHttp = (url: URL | null): url is URL =>
  url?.protocol === "https:" || url?.protocol === "http:";

/**
 * Where to look for a configured server's icon: the site an administrator
 * chose, what the backend declares, then the sites its address suggests.
 */
export function serverIconSources(server: {
  url: string | null;
  chosenSite?: string;
  identity?: ServerIdentity;
}): IconSource[] {
  const url = parse(server.url);
  const { icons = [], websiteUrl } = server.identity ?? {};
  const site = parse(websiteUrl);
  return [
    ...(server.chosenSite
      ? [{ kind: "site" as const, url: server.chosenSite, allowPrivate: true }]
      : []),
    ...icons.slice(0, 3).map(({ src }) => ({
      kind: "image" as const,
      url: src,
      // The backend's own host is already reached; any other is its claim.
      allowPrivate: url !== null && parse(src)?.hostname === url.hostname,
    })),
    ...(isHttp(site) ? [{ kind: "site" as const, url: site.origin }] : []),
    // On this machine it is most often the gateway itself (OpenAPI servers),
    // whose icon would say nothing about the service.
    ...(isHttp(url) && !LOOPBACK.test(url.hostname) ? sitesOf(url) : []),
  ];
}

/** Where to look for a catalogue entry's icon. All of it is third-party. */
export function catalogIconSources(
  entry: Pick<CatalogEntry, "websiteUrl" | "remote">,
  iconUrl: string | null,
): IconSource[] {
  const site = parse(entry.websiteUrl);
  const remote = parse(entry.remote?.url);
  const known = remote && featuredSites.get(remote.hostname);
  return [
    ...(known ? [{ kind: "site" as const, url: known }] : []),
    ...(iconUrl ? [{ kind: "image" as const, url: iconUrl }] : []),
    // A repository's page would show the code host's icon.
    ...(isHttp(site) && !/(^|\.)(github|gitlab)\.com$/.test(site.hostname)
      ? [{ kind: "site" as const, url: site.origin }]
      : []),
    ...(isHttp(remote)
      ? sitesOf(remote).map(({ kind, url }) => ({ kind, url }))
      : []),
  ];
}
