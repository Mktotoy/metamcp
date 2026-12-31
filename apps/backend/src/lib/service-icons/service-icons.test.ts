import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/utils/logger", () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { fetchIcon, iconLinks, type IconSource } from "./fetch-icon";
import { IconCache } from "./icon-cache";
import {
  catalogIconSources,
  parentSite,
  serverIconSources,
} from "./icon-sources";
import { toImageData } from "./image-data";

const PNG = Buffer.from("\x89PNG\r\n\x1a\nrest", "latin1");
const SVG = Buffer.from(
  '<?xml version="1.0"?><!-- logo --><svg xmlns="x"></svg>',
);

describe("toImageData", () => {
  it("names the type from the bytes", () => {
    expect(toImageData(PNG)).toMatch(/^data:image\/png;base64,/);
    expect(toImageData(SVG)).toMatch(/^data:image\/svg\+xml;base64,/);
  });

  it.each(["", "<html><svg></svg></html>", "plain text", "<svgfoo>"])(
    "refuses %j",
    (text) => expect(toImageData(Buffer.from(text))).toBeNull(),
  );
});

describe("iconLinks", () => {
  it("puts a sharp icon first and leaves out what is not one", () => {
    const html = `
      <link rel="stylesheet" href="/a.css">
      <link rel="mask-icon" href="/mask.svg">
      <link rel="icon" sizes="16x16" href="/16.png">
      <link rel=icon sizes=48x48 href=/48.png>
      <link rel='shortcut icon' href='//cdn.example/logo.svg'>
      <link rel="icon" media="(prefers-color-scheme: dark)" href="/dark.svg">`;
    expect(
      iconLinks(html, new URL("https://a.example/x/")).map(String),
    ).toEqual([
      "https://cdn.example/logo.svg",
      "https://a.example/48.png",
      "https://a.example/16.png",
    ]);
  });
});

describe("fetchIcon", () => {
  const seen: string[] = [];
  let server: Server;
  let base: string;

  beforeAll(async () => {
    server = createServer((req, res) => {
      seen.push(`${req.url} ${req.headers["x-gateway-auth"] ?? "-"}`);
      if (req.url === "/") {
        res.end('<link rel="icon" href="/logo.png">');
      } else if (req.url === "/logo.png") {
        res.end(PNG);
      } else if (req.url === "/moved") {
        res.writeHead(302, { location: "/logo.png" }).end();
      } else if (req.url === "/inside") {
        const { port } = server.address() as AddressInfo;
        res
          .writeHead(302, { location: `http://localhost:${port}/logo.png` })
          .end();
      } else if (req.url === "/huge") {
        res.end(Buffer.concat([PNG, Buffer.alloc(70_000)]));
      } else {
        res.writeHead(404).end();
      }
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    vi.stubEnv("GATEWAY_BACKEND_SECRET", "s".repeat(64));
  });
  afterAll(() => {
    vi.unstubAllEnvs();
    server.close();
  });

  const image = (path: string, allowPrivate = true): IconSource => ({
    kind: "image",
    url: base + path,
    allowPrivate,
  });

  it("follows the icon a page names, without the gateway's secret", async () => {
    seen.length = 0;
    const icon = await fetchIcon([
      { kind: "site", url: `${base}/mcp`, allowPrivate: true },
    ]);
    expect(icon).toBe(toImageData(PNG));
    expect(seen).toEqual(["/ -", "/logo.png -"]);
  });

  it("never reaches a private address a third party named", async () => {
    seen.length = 0;
    expect(await fetchIcon([image("/logo.png", false)])).toBeNull();
    expect(seen).toEqual([]);
  });

  it("follows a redirect on the same host only", async () => {
    expect(await fetchIcon([image("/moved")])).toBe(toImageData(PNG));
    expect(await fetchIcon([image("/inside")])).toBeNull();
  });

  it("goes on to the next source when one is missing or too heavy", async () => {
    const inline = {
      kind: "image" as const,
      url: `data:image/png;base64,${PNG.toString("base64")}`,
    };
    expect(await fetchIcon([image("/none"), image("/huge"), inline])).toBe(
      inline.url,
    );
    expect(await fetchIcon([image("/none")])).toBeNull();
  });
});

describe("icon sources", () => {
  const parent = (host: string) => parentSite(new URL(`https://${host}`));

  it("goes up to the vendor's site, never to a shared host", () => {
    expect(parent("mcp.example.com")).toBe("https://example.com");
    for (const host of [
      "example.com",
      "example.co.uk",
      "someone.workers.dev",
      "paperless",
      "192.0.2.4",
      "[2001:db8::1]",
    ]) {
      expect(parent(host), host).toBeNull();
    }
  });

  it("asks the chosen site first, then what the backend declares", () => {
    const sources = serverIconSources({
      url: "http://tool:8000/mcp",
      chosenSite: "http://nas/",
      identity: {
        icons: [
          { src: "http://tool:8000/i.png" },
          { src: "http://other/i.png" },
        ],
        websiteUrl: "https://tool.example/docs",
      },
    });
    expect(sources).toEqual([
      { kind: "site", url: "http://nas/", allowPrivate: true },
      { kind: "image", url: "http://tool:8000/i.png", allowPrivate: true },
      { kind: "image", url: "http://other/i.png", allowPrivate: false },
      { kind: "site", url: "https://tool.example" },
      { kind: "site", url: "http://tool:8000", allowPrivate: true },
    ]);
  });

  it("has nowhere to look for a command or an OpenAPI server", () => {
    expect(serverIconSources({ url: null })).toEqual([]);
    expect(
      serverIconSources({ url: "http://127.0.0.1:12008/openapi-mcp/x" }),
    ).toEqual([]);
  });

  it("never allows a private address for a catalogue entry", () => {
    const sources = catalogIconSources(
      {
        websiteUrl: "https://github.com/someone/tool",
        remote: {
          type: "STREAMABLE_HTTP",
          url: "http://192.168.1.1/mcp",
          headers: [],
        },
      },
      "https://a.example/i.png",
    );
    expect(sources.some((source) => source.allowPrivate)).toBe(false);
    expect(sources.map(({ url }) => url)).toEqual([
      "https://a.example/i.png",
      "http://192.168.1.1",
    ]);
  });
});

describe("IconCache", () => {
  it("answers at once, fetches each icon once, then has it", async () => {
    const fetch = vi.fn(async ([source]: readonly IconSource[]) =>
      source?.url.includes("none") ? null : "data:image/png;base64,",
    );
    const cache = new IconCache(fetch);
    const wanted = new Map<string, IconSource[]>([
      ["a", [{ kind: "site", url: "https://a.example" }]],
      ["same", [{ kind: "site", url: "https://a.example" }]],
      ["none", [{ kind: "site", url: "https://none.example" }]],
      ["stdio", []],
    ]);
    expect(cache.read(wanted)).toEqual({ icons: {}, pending: true });
    await vi.waitFor(() => expect(cache.read(wanted).pending).toBe(false));
    expect(Object.keys(cache.read(wanted).icons)).toEqual(["a", "same"]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
