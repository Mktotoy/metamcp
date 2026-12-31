import { fetch as undiciFetch } from "undici";

import { assertPublicMcpUrl, createPinnedAgent } from "../metamcp/url-guard";
import { bytesOfDataUrl, toImageData } from "./image-data";

/** Where an icon may be found. */
export interface IconSource {
  /** An image, or a site whose page names its icon. */
  kind: "image" | "site";
  url: string;
  /**
   * The host may be on the private network: only for an address the gateway
   * already connects to, or that an administrator typed. Anything a third
   * party supplied stays public-only.
   */
  allowPrivate?: boolean;
}

const MAX_ICON_BYTES = 64 * 1024;
const MAX_PAGE_BYTES = 512 * 1024;
const TIMEOUT_MS = 6_000;
const MAX_REDIRECTS = 3;
const MAX_LINKS = 3;

interface Download {
  bytes: Buffer;
  /** After redirects: what the page's relative links resolve against. */
  url: URL;
}

/** The body, or null once it passes `max` (a page is cut there instead). */
async function readBody(
  body: AsyncIterable<Uint8Array> | null,
  max: number,
  cut: boolean,
): Promise<Buffer | null> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of body ?? []) {
    chunks.push(chunk);
    size += chunk.length;
    if (size > max) return cut ? Buffer.concat(chunks) : null;
  }
  return Buffer.concat(chunks);
}

/**
 * A GET that carries nothing of the gateway's: no credential, no cookie, no
 * trust header. Each hop's host is checked and its connection pinned to the
 * checked addresses (see url-guard). Private addresses are allowed on the
 * first host only, so a redirect cannot lead inside the network.
 */
async function download(
  source: { url: string | URL; allowPrivate?: boolean },
  accept: string,
  max: number,
  cut = false,
): Promise<Download | null> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const first = new URL(source.url);
  let url = first;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const allowPrivate =
      source.allowPrivate === true && url.hostname === first.hostname;
    const { addresses } = await assertPublicMcpUrl(url, {
      allowPrivateAddresses: allowPrivate,
      ...(allowPrivate ? {} : { allowedHosts: [] }),
    });
    const agent = addresses.length ? createPinnedAgent(addresses) : undefined;
    try {
      const response = await undiciFetch(url, {
        headers: { accept, "user-agent": "Mozilla/5.0 (compatible; MetaMCP)" },
        redirect: "manual",
        signal,
        dispatcher: agent,
      });
      const location = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && location) {
        url = new URL(location, url);
        continue;
      }
      if (!response.ok) return null;
      const bytes = await readBody(response.body, max, cut);
      return bytes && { bytes, url };
    } finally {
      // Not awaited: a body left unread is dropped with its connection.
      void agent?.destroy();
    }
  }
  return null;
}

const attribute = (tag: string, name: string): string | undefined => {
  const match = new RegExp(
    `\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
    "i",
  ).exec(tag);
  return match?.[1] ?? match?.[2] ?? match?.[3];
};

/** The icons a page names, best first: sharp at 32 px, and not too heavy. */
export function iconLinks(html: string, page: URL): URL[] {
  const found: { url: URL; score: number }[] = [];
  for (const [tag] of html.matchAll(/<link\b[^>]*>/gi)) {
    const rel = (attribute(tag, "rel") ?? "").toLowerCase().split(/\s+/);
    const touch = rel.some((name) => name.startsWith("apple-touch-icon"));
    const href = attribute(tag, "href");
    if (!href || !(touch || rel.includes("icon"))) continue;
    // A variant for one colour scheme only may be white on our white tile.
    if (/dark/i.test(attribute(tag, "media") ?? "")) continue;
    let url: URL;
    try {
      url = new URL(href.replace(/&amp;/g, "&"), page);
    } catch {
      continue;
    }
    const size = parseInt(attribute(tag, "sizes") ?? "", 10);
    const score = /\.svg$/i.test(url.pathname)
      ? 4
      : size >= 32 && size <= 128
        ? 3
        : touch
          ? 2
          : size < 32
            ? 0
            : 1;
    found.push({ url, score });
  }
  return found.sort((a, b) => b.score - a.score).map(({ url }) => url);
}

async function imageAt(source: {
  url: string | URL;
  allowPrivate?: boolean;
}): Promise<string | null> {
  const inline = bytesOfDataUrl(String(source.url));
  if (inline) {
    return inline.length > MAX_ICON_BYTES ? null : toImageData(inline);
  }
  const file = await download(source, "image/*", MAX_ICON_BYTES);
  return file && toImageData(file.bytes);
}

async function siteIcon(source: IconSource): Promise<string | null> {
  const root = new URL("/", source.url);
  const page = await download(
    { ...source, url: root },
    "text/html",
    MAX_PAGE_BYTES,
    true,
  ).catch(() => null);
  const links = page
    ? iconLinks(page.bytes.toString("utf8"), page.url).slice(0, MAX_LINKS)
    : [];
  for (const url of [...links, new URL("/favicon.ico", page?.url ?? root)]) {
    // The page chose this address, so only its own host keeps the exemption.
    const allowPrivate =
      source.allowPrivate === true && url.hostname === root.hostname;
    const icon = await imageAt({ url, allowPrivate }).catch(() => null);
    if (icon) return icon;
  }
  return null;
}

/** The first icon found, as a `data:` image. Never throws. */
export async function fetchIcon(
  sources: readonly IconSource[],
): Promise<string | null> {
  for (const source of sources) {
    const icon = await (
      source.kind === "image" ? imageAt(source) : siteIcon(source)
    ).catch(() => null);
    if (icon) return icon;
  }
  return null;
}
